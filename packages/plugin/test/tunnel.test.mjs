// 隧道层单测：frp 适配器纯函数（地址解析/配置生成/URL推导/admin状态提取/真实验证）
// + TunnelManager 生命周期红线 + 公网地址自动发现
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import {
  buildFrpcToml, derivePublicUrl, parseServerAddr, publicUrlFromAdminStatus, validateFrp,
} from '../src/tunnels/frp.mjs';
import { getAdapter, listAdapters } from '../src/tunnels/index.mjs';
import { createTunnelManager } from '../src/tunnel.mjs';

// ---------- frps 地址解析 ----------

describe('frp parseServerAddr', () => {
  test('纯地址 → 默认 7000', () => {
    assert.deepEqual(parseServerAddr('frps.example.com'), { host: 'frps.example.com', port: 7000 });
  });
  test('host:port', () => {
    assert.deepEqual(parseServerAddr('frps.example.com:7100'), { host: 'frps.example.com', port: 7100 });
    assert.deepEqual(parseServerAddr('192.0.2.4:7000'), { host: '192.0.2.4', port: 7000 });
  });
  test('容忍误粘贴的 http(s):// 前缀与尾部斜杠', () => {
    assert.deepEqual(parseServerAddr('http://frps.example.com:7000/'), { host: 'frps.example.com', port: 7000 });
    assert.deepEqual(parseServerAddr('https://192.0.2.4'), { host: '192.0.2.4', port: 7000 });
  });
  test('IPv6 [::1]:7000', () => {
    assert.deepEqual(parseServerAddr('[::1]:7000'), { host: '::1', port: 7000 });
  });
  test('空地址 / 非法端口 → 报错', () => {
    assert.throws(() => parseServerAddr(''), /地址|required/);
    assert.throws(() => parseServerAddr('host:abc'), /端口|port/);
    assert.throws(() => parseServerAddr('host:99999'), /端口|port/);
  });
});

// ---------- frp 配置生成 ----------

describe('frp buildFrpcToml', () => {
  const base = { config: { serverAddr: '192.0.2.4:7000', token: 'secret-token' }, localPort: 3083, adminPort: 17400, logFile: '/tmp/frpc.log' };

  test('默认字段齐全，localPort 指向注入端口', () => {
    const t = buildFrpcToml({ ...base, config: { ...base.config, remotePort: 63082 } });
    assert.match(t, /serverAddr = "192\.0\.2\.4"/);
    assert.match(t, /serverPort = 7000/);
    assert.match(t, /auth\.token = "secret-token"/);
    assert.match(t, /loginFailExit = false/);
    assert.match(t, /transport\.tls\.enable = true/);
    assert.match(t, /type = "tcp"/);
    assert.match(t, /localPort = 3083/);
    assert.match(t, /remotePort = 63082/);
    assert.match(t, /transport\.useEncryption = true/);
    assert.match(t, /webServer\.port = 17400/);
  });

  test('remotePort 缺省 0（frps 随机分配，运行时从 admin API 发现）', () => {
    const t = buildFrpcToml(base);
    assert.match(t, /remotePort = 0/);
  });

  test('旧版分开填的 serverPort 并入地址（地址不含端口时）', () => {
    const t = buildFrpcToml({ ...base, config: { serverAddr: '192.0.2.4', serverPort: 7100, token: 'x-token-1' } });
    assert.match(t, /serverAddr = "192\.0\.2\.4"/);
    assert.match(t, /serverPort = 7100/);
  });

  test('缺 token → 报错', () => {
    assert.throws(() => buildFrpcToml({ ...base, config: { serverAddr: 'x' } }), /token/);
  });

  test('缺地址 → 报错', () => {
    assert.throws(() => buildFrpcToml({ ...base, config: { token: 'x' } }), /地址|address/);
  });

  test('tlsDisable 可显式关闭传输层 TLS（老 frps）', () => {
    const t = buildFrpcToml({ ...base, config: { ...base.config, tlsDisable: true } });
    assert.match(t, /transport\.tls\.enable = false/);
  });
});

describe('frp derivePublicUrl / publicUrlFromAdminStatus', () => {
  test('tcp → http://host:remotePort', () => {
    assert.equal(derivePublicUrl({ serverAddr: '192.0.2.4:7000', remotePort: 63082 }), 'http://192.0.2.4:63082');
  });
  test('remotePort 留空 → 空（由 admin API 发现补全）', () => {
    assert.equal(derivePublicUrl({ serverAddr: '192.0.2.4:7000' }), '');
  });
  test('legacy serverPort 合并', () => {
    assert.equal(derivePublicUrl({ serverAddr: '192.0.2.4', serverPort: 7000, remotePort: 63082 }), 'http://192.0.2.4:63082');
  });
  test('admin 状态：running + remote_addr → 公网 URL', () => {
    const st = { proxies: [{ name: 'dsh-relay', status: 'running', remote_addr: '0.0.0.0:63999' }] };
    assert.equal(publicUrlFromAdminStatus(st, { serverAddr: 'frps.example.com:7000' }), 'http://frps.example.com:63999');
  });
  test('admin 状态：未 running / 无端口 → null', () => {
    assert.equal(publicUrlFromAdminStatus({ proxies: [{ name: 'dsh-relay', status: 'starting' }] }, { serverAddr: 'x:7000' }), null);
    assert.equal(publicUrlFromAdminStatus({ proxies: [{ name: 'dsh-relay', status: 'running' }] }, { serverAddr: 'x:7000' }), null);
    assert.equal(publicUrlFromAdminStatus({}, { serverAddr: 'x:7000' }), null);
  });
});

// ---------- 真实验证（探针 frpc 子进程，全部 mock） ----------

describe('frp validateFrp', () => {
  let DIR;
  beforeEach(() => { DIR = mkdtempSync(join(tmpdir(), 'relay-frp-validate-')); });
  afterEach(() => { rmSync(DIR, { recursive: true, force: true }); });

  function fakeChild() {
    const c = new EventEmitter();
    c.pid = 100000 + Math.floor(Math.random() * 899999);
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.kill = () => {};
    return c;
  }

  test('登录成功 + admin 立即就绪 → ok 且返回公网 URL', async () => {
    const calls = [];
    const spawnImpl = (bin, args) => {
      calls.push(args[0]);
      const c = fakeChild();
      if (args[0] === 'verify') {
        queueMicrotask(() => c.emit('exit', 0, null));
      } else {
        queueMicrotask(() => {
          c.stdout.emit('data', '2026-10-03 10:00:00 [I] login to server success, get run id [abc]\n');
          c.emit('exit', 0, null);
        });
      }
      return c;
    };
    const fetchImpl = async () => ({ ok: true, json: async () => ({ proxies: [{ name: 'dsh-relay', status: 'running', remote_addr: '0.0.0.0:63998' }] }) });
    const r = await validateFrp({
      bin: '/fake/frpc', config: { serverAddr: 'frps.example.com:7000', token: 'tok-123456' },
      localPort: 3083, dir: DIR, adminPort: 17401, spawnImpl, fetchImpl,
    });
    assert.equal(r.ok, true);
    assert.equal(r.url, 'http://frps.example.com:63998');
    assert.deepEqual(calls, ['verify', '-c'], '必须先 verify 再探针');
  });

  test('登录失败（token 错，进程退出）→ ok=false 且带日志尾部', async () => {
    const spawnImpl = (bin, args) => {
      const c = fakeChild();
      if (args[0] === 'verify') queueMicrotask(() => c.emit('exit', 0, null));
      else queueMicrotask(() => {
        c.stdout.emit('data', "[E] login to server error: token in login doesn't match token from configuration\n");
        c.emit('exit', 1, null);
      });
      return c;
    };
    const r = await validateFrp({
      bin: '/fake/frpc', config: { serverAddr: '192.0.2.4:7000', token: 'bad-token-1' },
      localPort: 3083, dir: DIR, adminPort: 17401, spawnImpl,
    });
    assert.equal(r.ok, false);
    assert.match(r.detail, /登录|login/i);
    assert.match(r.detail, /token/i);
  });

  test('配置非法（缺 token）→ 直接失败，不 spawn', async () => {
    const spawned = [];
    const r = await validateFrp({
      bin: '/fake/frpc', config: { serverAddr: '192.0.2.4:7000' },
      localPort: 3083, dir: DIR, adminPort: 17401, spawnImpl: () => { spawned.push(1); return fakeChild(); },
    });
    assert.equal(r.ok, false);
    assert.match(r.detail, /token/);
    assert.equal(spawned.length, 0);
  });

  test('verify 失败 → 失败且不进探针阶段', async () => {
    let probes = 0;
    const spawnImpl = (bin, args) => {
      const c = fakeChild();
      if (args[0] === 'verify') queueMicrotask(() => c.emit('exit', 1, null));
      else probes += 1;
      return c;
    };
    const r = await validateFrp({
      bin: '/fake/frpc', config: { serverAddr: '192.0.2.4:7000', token: 'tok-123456' },
      localPort: 3083, dir: DIR, adminPort: 17401, spawnImpl,
    });
    assert.equal(r.ok, false);
    assert.match(r.detail, /verify/);
    assert.equal(probes, 0, 'verify 失败不允许进入真实登录');
  });

  test('探针配置落盘 0600 且 loginFailExit=true、无 log.to', async () => {
    const spawnImpl = (bin, args) => {
      const c = fakeChild();
      if (args[0] === 'verify') queueMicrotask(() => c.emit('exit', 0, null));
      else queueMicrotask(() => { c.stdout.emit('data', 'login to server success\n'); c.emit('exit', 0, null); });
      return c;
    };
    const fetchImpl = async () => null;
    await validateFrp({
      bin: '/fake/frpc', config: { serverAddr: '192.0.2.4:7000', token: 'tok-123456' },
      localPort: 3083, dir: DIR, adminPort: 17401, spawnImpl, fetchImpl,
    });
    const probe = readFileSync(join(DIR, 'frpc-probe.toml'), 'utf8');
    assert.match(probe, /loginFailExit = true/);
    assert.doesNotMatch(probe, /log\.to/);
  });
});

// ---------- 注册表与二进制定位 ----------

describe('adapter registry / resolveBin', () => {
  test('注册表只有 frp 且 getAdapter 正常', () => {
    const list = listAdapters();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'frp');
    assert.ok(getAdapter('frp') && !getAdapter('nope'));
  });

  test('override 路径不存在 → 明确报错原因', () => {
    const r = getAdapter('frp').resolveBin({ binPath: '/no/such/frpc' });
    assert.equal(r.bin, null);
    assert.match(r.reason, /\/no\/such\/frpc/);
  });

  test('PATH 命中 → 返回绝对路径', () => {
    const dir = mkdtempSync(join(tmpdir(), 'relay-bin-'));
    const fake = join(dir, 'frpc');
    writeFileSync(fake, '#!/bin/sh\nexit 0\n');
    chmodSync(fake, 0o755);
    const prev = process.env.PATH;
    process.env.PATH = dir;
    try {
      const r = getAdapter('frp').resolveBin({});
      assert.equal(r.bin, fake);
    } finally {
      process.env.PATH = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ---------- TunnelManager 生命周期（红线回归） ----------

describe('TunnelManager', () => {
  let HOME;

  function fakeChild() {
    const c = new EventEmitter();
    c.pid = 100000 + Math.floor(Math.random() * 899999);
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.kill = () => {};
    return c;
  }

  /** 可复用的 spawn mock：verify 子命令自动 exit(0)（不算主进程）；默认主进程异步 exit(0)，exitCode=null 则不退出。 */
  function makeSpawnMock(spawned, { exitCode = 0 } = {}) {
    return (bin, args) => {
      const c = fakeChild();
      if (args[0] === 'verify') {
        queueMicrotask(() => c.emit('exit', 0, null));
        return c;
      }
      spawned.push({ c, bin, args });
      if (exitCode !== null) queueMicrotask(() => c.emit('exit', exitCode, null));
      return c;
    };
  }

  function fakeBinDir() {
    const dir = mkdtempSync(join(tmpdir(), 'relay-fake-bin-'));
    const bin = join(dir, 'fake-frpc');
    writeFileSync(bin, '#!/bin/sh\nexit 0\n');
    chmodSync(bin, 0o755);
    return { dir, bin };
  }

  beforeEach(() => {
    HOME = mkdtempSync(join(tmpdir(), 'relay-tunnel-mgr-'));
  });

  afterEach(() => {
    rmSync(HOME, { recursive: true, force: true });
  });

  function makeManager(hooks = {}, onChange = () => {}) {
    return createTunnelManager({
      home: HOME,
      localPort: 3083,
      onChange,
      log: { info: () => {}, warn: () => {} },
      hooks: { killGraceMs: 30, ...hooks },
    });
  }

  test('缺二进制 → error 态，不 spawn、不重试', async () => {
    const spawned = [];
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned) });
    await assert.rejects(
      () => m.start({ tool: 'frp', config: { binPath: '/no/such/frpc', serverAddr: 'x', token: 'y' } }),
      /\/no\/such\/frpc/,
    );
    assert.equal(m.snapshot().phase, 'error');
    assert.equal(spawned.length, 0);
  });

  test('缺 token（配置类错误）→ error 态，不 spawn', async () => {
    const { bin } = fakeBinDir();
    const spawned = [];
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned) });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: '192.0.2.4:7000' } });
    assert.equal(m.snapshot().phase, 'error');
    assert.match(m.snapshot().detail, /token/);
    assert.equal(spawned.length, 0);
    m.stop();
    rmSync(bin, { force: true });
  });

  test('正常启动：spawn 一次、frpc.toml 落盘、含注入端口、verify 先行', async () => {
    const { dir, bin } = fakeBinDir();
    const spawned = [];
    const calls = [];
    const spawnImpl = (b, args) => {
      calls.push([b, args]);
      return makeSpawnMock(spawned, { exitCode: null })(b, args);
    };
    const m = makeManager({ spawnImpl });
    const s = await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: '192.0.2.4:7000', token: 'tok-123456', remotePort: 63082 } });
    assert.equal(s.phase, 'running');
    assert.equal(calls[0][1][0], 'verify', 'frp 必须先 verify 再 spawn');
    assert.equal(spawned.length, 1);
    const tomlPath = join(HOME, 'dsh-relay', 'tunnel', 'frp', 'frpc.toml');
    assert.ok(existsSync(tomlPath));
    const toml = readFileSync(tomlPath, 'utf8');
    assert.match(toml, /localPort = 3083/);
    assert.match(toml, /auth\.token = "tok-123456"/);
    m.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  test('verify 失败 → error 态且不 spawn 主进程、不自动重试', async () => {
    const { bin } = fakeBinDir();
    const spawned = [];
    const spawnImpl = (b, args) => {
      const c = fakeChild();
      if (args[0] === 'verify') queueMicrotask(() => c.emit('exit', 1, null)); // verify 失败
      else spawned.push(c);
      return c;
    };
    const m = makeManager({ spawnImpl });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    const s = m.snapshot();
    assert.equal(s.phase, 'error');
    assert.match(s.detail, /verify/);
    assert.equal(spawned.length, 0);
    m.stop();
    rmSync(bin, { force: true });
  });

  test('once 守卫：exit+error 双触发只调度一次重启，退避后只补一次 spawn', async () => {
    const spawned = [];
    const spawnImpl = (b, args) => {
      if (args[0] === 'verify') { const v = fakeChild(); queueMicrotask(() => v.emit('exit', 0, null)); return v; }
      const c = fakeChild();
      spawned.push(c);
      queueMicrotask(() => { c.emit('exit', 1, null); c.emit('error', new Error('boom')); });
      return c;
    };
    const { bin } = fakeBinDir();
    const m = makeManager({ spawnImpl });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    const s = m.snapshot();
    assert.equal(s.phase, 'backoff');
    assert.equal(s.attempts, 1, 'exit+error 双触发只能计一次');
    await new Promise((r) => setTimeout(r, 1600)); // 等第一期退避（1s±20%）
    assert.equal(spawned.length, 2, `expected exactly 2 spawns, got ${spawned.length}`);
    m.stop();
    rmSync(bin, { force: true });
  });

  test('退避计数随连续失败递增，重启延时不超过 60s 封顶', async () => {
    const { bin } = fakeBinDir();
    const snaps = [];
    const m = makeManager({ spawnImpl: makeSpawnMock([]) }, (s) => snaps.push(s));
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    // 直驱 _start（模拟退避定时器到期），连续失败 8 轮
    for (let i = 0; i < 8; i++) {
      await m._start();
      await new Promise((r) => setTimeout(r, 0)); // 让 microtask 的 exit 落地
    }
    const backoffs = snaps.filter((s) => s.phase === 'backoff');
    assert.ok(backoffs.length >= 8, `expected >=8 backoff snapshots, got ${backoffs.length}`);
    const delays = backoffs.map((s) => s.nextRetryAt - Date.now());
    assert.ok(backoffs[backoffs.length - 1].attempts >= 8, '退避计数必须递增');
    for (const d of delays) assert.ok(d <= 61_000, `backoff ${d}ms 超过封顶`);
    m.stop();
    rmSync(bin, { force: true });
  });

  test('稳定运行≥60s 后退出 → 退避计数复位（nowImpl 注入）', async () => {
    let now = Date.now();
    const { bin } = fakeBinDir();
    const spawned = [];
    const m = makeManager({ nowImpl: () => now, spawnImpl: makeSpawnMock(spawned, { exitCode: null }) });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    assert.equal(m.snapshot().attempts, 0);
    now += 61_000; // 稳定运行 61s
    spawned[0].c.emit('exit', 0, null);
    assert.equal(m.snapshot().attempts, 1, '退避应从 1 重新起算（已复位）');
    m.stop();
    rmSync(bin, { force: true });
  });

  test('stop()：SIGTERM 进程组，宽限期后 SIGKILL', async () => {
    const { bin } = fakeBinDir();
    const spawned = [];
    const kills = [];
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned, { exitCode: null }), killImpl: (pid, sig) => kills.push([pid, sig]) });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    const pid = spawned[0].c.pid;
    m.stop();
    assert.deepEqual(kills.filter(([, x]) => x === 'SIGTERM'), [[pid, 'SIGTERM']]);
    assert.equal(m.snapshot().phase, 'idle');
    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(kills.filter(([, x]) => x === 'SIGKILL'), [[pid, 'SIGKILL']], '宽限期后必须 SIGKILL');
    rmSync(bin, { force: true });
  });

  test('stop 后退出不触发重启（stopped 守卫）', async () => {
    const { bin } = fakeBinDir();
    const spawned = [];
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned, { exitCode: null }) });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } });
    m.stop();
    const n = spawned.length;
    spawned[0].c.emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(spawned.length, n, 'stop 后不允许再 spawn');
    rmSync(bin, { force: true });
  });

  test('remotePort 留空 → 从 admin API 自动发现公网地址，拿到即停轮询', async () => {
    const { dir, bin } = fakeBinDir();
    const spawned = [];
    let fetchCalls = 0;
    const fetchImpl = async () => {
      fetchCalls += 1;
      return { ok: true, json: async () => ({ proxies: [{ name: 'dsh-relay', status: 'running', remote_addr: '0.0.0.0:63999' }] }) };
    };
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned, { exitCode: null }), fetchImpl });
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: '192.0.2.4:7000', token: 'tok-123456' } });
    assert.equal(m.snapshot().publicUrl, '');
    await new Promise((r) => setTimeout(r, 3300)); // 等 URL_POLL_MS 第一轮
    assert.equal(m.snapshot().publicUrl, 'http://192.0.2.4:63999');
    const n = fetchCalls;
    await new Promise((r) => setTimeout(r, 3300));
    assert.equal(fetchCalls, n, '拿到地址后必须停止轮询（有界）');
    m.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  test('幂等：同配置重复 start 不重复 spawn；换配置触发干净重启', async () => {
    const { bin } = fakeBinDir();
    const spawned = [];
    const kills = [];
    const m = makeManager({ spawnImpl: makeSpawnMock(spawned, { exitCode: null }), killImpl: (pid, sig) => kills.push([pid, sig]) });
    const cfg = { tool: 'frp', config: { binPath: bin, serverAddr: 'x:7000', token: 'tok-123456' } };
    await m.start(cfg);
    await m.start(cfg);
    await m.start(cfg);
    assert.equal(spawned.length, 1, '同配置幂等');
    await m.start({ tool: 'frp', config: { binPath: bin, serverAddr: 'y:7000', token: 'tok-123456' } });
    assert.equal(spawned.length, 2, '换配置必须重启');
    assert.ok(kills.some(([, sig]) => sig === 'SIGTERM'), '旧进程必须被收割');
    m.stop();
    rmSync(bin, { force: true });
  });
});
