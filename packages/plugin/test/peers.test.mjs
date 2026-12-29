// peers 通道：服务端 ctl 广播「在线机器清单」+ 插件 relay.peers RPC
//
// 覆盖三件事：
//   1. 服务端确实推 peers 帧，结构正确且**不含** token / PIN / domain；
//   2. 插件 relay.peers RPC 返回同结构，且 self = 本机 client id；
//   3. 老服务端（不发 peers 帧）→ 插件返回 { peers: [], self: null }，不报错。
//
// 真实链路：真实 relay server → 真实 RelayClient → 真实 service → 真实 index.js handler → HTTP。
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';

process.env.RELAY_INSECURE = '1'; // 测试环境无证书：server 走纯 HTTP 模式
// PIN/设置落盘目录隔离到临时目录，别碰真实 ~/.dsh
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'dsh-relay-peers-'));

const { createRelayServer } = await import('../../server/src/server.mjs');
const { createRelayService } = await import('../src/service.mjs');
const { apply } = await import('../src/index.js');
const { RELAY_ENDPOINTS, redactStatus, relayLocationEntries, relayPeerDisplayName } = await import('../client/api.js');

const TOKEN_A = 'peer-token-a-0123456789abcd';
const TOKEN_B = 'peer-token-b-0123456789abcd';
const DOMAIN_A = 'alpha.peer.test';

const PORT_RELAY = 13850;   // 真实服务端（多客户端）
const PORT_OLD = 13851;     // 假老服务端（只发 hello，不发 peers）
const PORT_RPC = 13852;     // 插件 RPC（宿主 webServer）
const PORT_RPC_LEGACY = 13854; // 老服务端场景的插件 RPC（独立端口，避免端口复用竞争）
const PORT_PROXY = 13853;   // 代理桩

const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 8000, step = 25) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const v = fn();
    if (v) return v;
    await waitMs(step);
  }
  throw new Error('waitFor timeout');
}

/** 插件侧代理桩：不真起代理，只给 service 一个可用端口。 */
const fakeProxy = {
  async createRelayProxy() {
    return { port: PORT_PROXY, inletPort: PORT_PROXY, tunnelPort: 0, close: async () => {} };
  },
};

/**
 * 起一套「插件宿主」：真实 service + 真实 index.js apply（RPC handler）
 * + 一个真实 http server 承载 /dsh-relay/ 前缀路由（走 rpc.mjs 的 loopback 栅栏）。
 */
function startPluginHost({ serverUrl, token, clientId, rpcPort = PORT_RPC }) {
  const routes = [];
  const disposers = [];
  const logger = { info: () => {}, warn: () => {}, error: () => {} };

  const webServer = {
    port: rpcPort,
    register(route) {
      routes.push(route);
      return () => { const i = routes.indexOf(route); if (i >= 0) routes.splice(i, 1); };
    },
  };
  const ctx = {
    logger: () => logger,
    webServer,
    effect(fn) { disposers.push(fn); },
    emit() {},
  };

  const service = createRelayService({
    dshPort: 3080,
    port: PORT_PROXY,
    getRelayConfig: () => ({ url: serverUrl, token, enabled: true }),
    saveRelayConfig: async () => {},
    getAccessMode: () => 'relay',
    hooks: { createProxy: fakeProxy.createRelayProxy },
    log: logger,
  });

  apply(ctx, {}, { service, dshPort: 3080, port: PORT_PROXY, launchToken: () => '', home: process.env.DSH_HOME });

  const httpServer = http.createServer({ keepAliveTimeout: 1 }, (req, res) => {
    for (const r of routes) {
      if (r.kind === 'prefix' && String(req.url ?? '').startsWith(r.path)) {
        r.handler(req, res);
        return;
      }
    }
    res.writeHead(404).end('not found');
  });

  return {
    service,
    httpServer,
    listen: () => new Promise((r) => httpServer.listen(rpcPort, '127.0.0.1', r)),
    close: async () => {
      await service.dispose();
      for (const d of disposers) { try { await d(); } catch { /* 忽略 */ } }
      await new Promise((r) => httpServer.close(r));
    },
    /** POST 一个 RPC 端点，返回解析后的 result。 */
    // 用裸 http.request（Connection: close）而非 fetch：
    // fetch 的 keep-alive 连接池在宿主被关掉后会复用旧 socket → ECONNRESET。
    call: (method, payload = {}, extraHeaders = {}) => new Promise((resolve, reject) => {
      const body = JSON.stringify({ rpcId: 'test-1', method, payload });
      const req = http.request({
        host: '127.0.0.1', port: rpcPort, path: RELAY_RPC_PATH(method), method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), connection: 'close', ...extraHeaders },
      }, (res) => {
        let out = '';
        res.on('data', (c) => { out += c; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(out);
            resolve(res.statusCode >= 400 ? { __status: res.statusCode, body: parsed } : parsed.result);
          } catch {
            // 栅栏拒绝时返回纯文本（如 'forbidden'），不是 JSON
            resolve({ __status: res.statusCode, body: out });
          }
        });
      });
      req.on('error', reject);
      req.end(body);
    }),
  };
}
const RELAY_RPC_PATH = (method) => `/dsh-relay/${method}`;

let relay;
let host;
let legacySrv;
let legacyHost;

// 服务端在整个文件内共用（describe 级别的 after 会在下一个 describe 的 before 之前跑，
// 提前关服会让插件宿主连不上 → 用文件级 before/after 统一管理生命周期）。
before(async () => {
  relay = createRelayServer({
    port: PORT_RELAY, host: '127.0.0.1',
    clients: [
      { id: 'alpha', token: TOKEN_A, domain: DOMAIN_A, name: '我的台式机' },
      { id: 'beta', token: TOKEN_B },
    ],
  });
  await relay.listen();
});
after(async () => { await relay?.close(); });

describe('peers 帧（服务端广播）', () => {

  test('hello 之后推 peers 帧：结构正确、含自身、online 反映连接状态', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT_RELAY}/__relay/ctl`, { headers: { 'x-relay-token': TOKEN_A } });
    const frames = [];
    ws.on('message', (raw) => { try { frames.push(JSON.parse(String(raw))); } catch { /* 忽略 */ } });
    await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });

    // 上报身份档案 → 服务端回一帧带 hostname/os 的 peers
    ws.send(JSON.stringify({ type: 'info', info: { hostname: 'alpha-pc', os: 'darwin arm64', macs: ['aa:bb'], ips: ['192.0.2.9'] } }));

    const peersFrame = await waitFor(() => {
      const f = frames.find((x) => x.type === 'peers' && x.peers?.some((p) => p.hostname === 'alpha-pc'));
      return f ?? null;
    });

    assert.equal(peersFrame.self, 'alpha', 'self 必须是本插件的 client id');
    assert.ok(Array.isArray(peersFrame.peers), 'peers 必须是数组');

    const alpha = peersFrame.peers.find((p) => p.id === 'alpha');
    const beta = peersFrame.peers.find((p) => p.id === 'beta');
    assert.ok(alpha && beta, 'peers 应包含全部已注册客户端');
    assert.equal(alpha.name, '我的台式机', '应带管理员设置的显示名');
    assert.equal(alpha.hostname, 'alpha-pc');
    assert.equal(alpha.os, 'darwin arm64');
    assert.equal(alpha.online, true, '控制通道在 → online=true');
    assert.equal(beta.online, false, 'beta 未连控制通道 → online=false');

    // 字段白名单：只允许 id/name/hostname/os/online
    for (const p of peersFrame.peers) {
      assert.deepEqual(
        Object.keys(p).sort(),
        ['hostname', 'id', 'name', 'online', 'os'],
        `peer 字段越界：${JSON.stringify(p)}`,
      );
    }
    ws.close();
  });

  test('peers 帧绝不含 token / PIN / domain', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT_RELAY}/__relay/ctl`, { headers: { 'x-relay-token': TOKEN_A } });
    const frames = [];
    ws.on('message', (raw) => { try { frames.push(JSON.parse(String(raw))); } catch { /* 忽略 */ } });
    await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
    await waitFor(() => frames.find((x) => x.type === 'peers') ?? null);

    const blob = JSON.stringify(frames.find((x) => x.type === 'peers'));
    assert.ok(!blob.includes(TOKEN_A), 'peers 帧不得含 token');
    assert.ok(!blob.includes(TOKEN_B), 'peers 帧不得含其他客户端的 token');
    assert.ok(!blob.includes(DOMAIN_A), 'peers 帧不得含 domain');
    assert.ok(!/pin|passw|secret/i.test(blob), 'peers 帧不得含口令类字段');
    ws.close();
  });
});

describe('插件 relay.peers RPC', () => {
  before(async () => {
    host = startPluginHost({ serverUrl: `ws://127.0.0.1:${PORT_RELAY}`, token: TOKEN_A, clientId: 'alpha' });
    await host.listen();
    await host.service.startRelay();
    await waitFor(() => host.service.peers().peers.length > 0);
  });
  after(async () => { await host?.close(); });

  test('返回 { self, peers }，结构与服务端帧一致', async () => {
    const result = await host.call(RELAY_ENDPOINTS.peers);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.self, 'alpha', 'self 应为本机 client id');
    assert.ok(Array.isArray(result.value.peers));
    const alpha = result.value.peers.find((p) => p.id === 'alpha');
    assert.ok(alpha, '应含自身条目');
    assert.equal(typeof alpha.online, 'boolean');
    assert.equal(typeof alpha.name, 'string');
    assert.equal(typeof alpha.hostname, 'string');
    assert.equal(typeof alpha.os, 'string');
    // 敏感字段不得出现
    const blob = JSON.stringify(result.value);
    assert.ok(!blob.includes(TOKEN_A), 'RPC 返回不得含 token');
    assert.ok(!blob.includes(DOMAIN_A), 'RPC 返回不得含 domain');
  });

  test('RPC 端点走 /dsh-relay/ 前缀路由（不新增免鉴权 HTTP 面）', () => {
    assert.equal(RELAY_ENDPOINTS.peers, 'relay.peers');
    // 服务端路由前缀仍是 /dsh-relay
    assert.equal(RELAY_RPC_PATH(RELAY_ENDPOINTS.peers), '/dsh-relay/relay.peers');
  });

  test('relay.status 也带上 peers/self（设置页轮询能拿到清单）', async () => {
    const result = await host.call(RELAY_ENDPOINTS.status);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.value.self, 'alpha');
    assert.ok(Array.isArray(result.value.peers));
    assert.ok(result.value.peers.length > 0);
    // 敏感字段不得混进 status
    const blob = JSON.stringify(result.value.peers);
    assert.ok(!blob.includes(TOKEN_A), 'status 的 peers 不得含 token');
    assert.ok(!blob.includes(DOMAIN_A), 'status 的 peers 不得含 domain');
  });

  test('跨站请求被 loopback 栅栏拦下（relay.peers 不开新的免鉴权面）', async () => {
    const res = await host.call(RELAY_ENDPOINTS.peers, {}, {
      host: `127.0.0.1:${PORT_RPC}`,
      origin: 'https://evil.example.com',
      'sec-fetch-site': 'cross-site',
    });
    // 栅栏生效 → 非 2xx（rpc.mjs 的 trustedLoopback / requestRejection）
    assert.ok(res?.__status >= 400, `跨站请求应被拒，实际：${JSON.stringify(res)}`);
  });
});

describe('老服务端兼容（不发 peers 帧）', () => {
  before(async () => {
    // 假老服务端：只发 hello / stats，压根没有 peers 帧
    legacySrv = new WebSocketServer({ port: PORT_OLD, host: '127.0.0.1' });
    legacySrv.on('connection', (ws) => {
      ws.send(JSON.stringify({ type: 'hello', server: 'dsh-relay-server/0.6.0', protocol: 1, client: 'legacy', pool: 8, portal: true }));
    });
    legacyHost = startPluginHost({ serverUrl: `ws://127.0.0.1:${PORT_OLD}`, token: TOKEN_A, clientId: 'legacy', rpcPort: PORT_RPC_LEGACY });
    await legacyHost.listen();
    await legacyHost.service.startRelay();
    await waitFor(() => legacyHost.service.peers());
  });
  after(async () => {
    await legacyHost?.close();
    await new Promise((r) => legacySrv?.close(r));
  });

  test('老服务端下 RPC 返回 { peers: [], self: null }，不报错', async () => {
    const result = await legacyHost.call(RELAY_ENDPOINTS.peers);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.value, { peers: [], self: null });
  });

  test('老服务端下 relay.status 仍正常（未破坏既有端点）', async () => {
    const result = await legacyHost.call(RELAY_ENDPOINTS.status);
    assert.equal(result.ok, true, JSON.stringify(result));
  });
});

describe('客户端 redactStatus 兜底', () => {
  test('老 host 无 peers 字段 → peers: []、self: null（选择器只显示「此计算机」）', () => {
    const r = redactStatus({ proxyRunning: true });
    assert.deepEqual(r.peers, []);
    assert.equal(r.self, null);
  });

  test('redactStatus(undefined) 也不抛错', () => {
    const r = redactStatus(undefined);
    assert.deepEqual(r.peers, []);
    assert.equal(r.self, null);
  });

  test('正常 peers 列表被透传（字段裁剪为白名单）', () => {
    const r = redactStatus({
      self: 'alpha',
      peers: [{ id: 'alpha', name: '台式机', hostname: 'pc', os: 'darwin', online: true, token: 'leak' }],
    });
    assert.equal(r.self, 'alpha');
    assert.equal(r.peers.length, 1);
    assert.deepEqual(Object.keys(r.peers[0]).sort(), ['hostname', 'id', 'name', 'online', 'os']);
  });
});

// ---- P2：工作位置选择器的纯逻辑（展示名回退 / online 过滤 / 隐藏条件） ----
//
// 这些函数住在 client/api.js（纯逻辑、无 DOM、无 React），所以能直接断言。
describe('客户端 工作位置条目（relayLocationEntries）', () => {
  test('展示名回退：name → hostname → id', () => {
    assert.equal(relayPeerDisplayName({ id: 'a', name: '我的台式机', hostname: 'pc' }), '我的台式机');
    assert.equal(relayPeerDisplayName({ id: 'a', name: '', hostname: 'pc' }), 'pc');
    assert.equal(relayPeerDisplayName({ id: 'a', name: '', hostname: '' }), 'a');
    assert.equal(relayPeerDisplayName({ id: 'a', name: '   ', hostname: '' }), 'a', '纯空白名按没有处理');
    assert.equal(relayPeerDisplayName(null), '');
  });

  test('self 为 null（未启用 relay / 老 host）→ hasRelay=false（指示与选择器都不显示）', () => {
    const e = relayLocationEntries(redactStatus({ proxyRunning: true }));
    assert.equal(e.hasRelay, false);
    assert.equal(e.self, null);
    assert.deepEqual(e.remotes, []);
  });

  test('self 有值 → 当前机器在清单里，其他机器进 remotes', () => {
    const e = relayLocationEntries(redactStatus({
      self: 'alpha',
      peers: [
        { id: 'alpha', name: '我的台式机', hostname: 'pc', os: 'darwin arm64', online: true },
        { id: 'beta', name: '笔记本', hostname: 'lap', os: 'linux', online: true },
      ],
    }));
    assert.equal(e.hasRelay, true);
    assert.equal(e.current.name, '我的台式机');
    assert.equal(e.current.id, 'alpha');
    assert.equal(e.remotes.length, 1);
    assert.equal(e.remotes[0].id, 'beta');
    assert.equal(e.remotes[0].name, '笔记本');
    assert.equal(e.remotes[0].os, 'linux');
  });

  test('online:false 的机器 selectable=false（离线置灰不可选）', () => {
    const e = relayLocationEntries(redactStatus({
      self: 'alpha',
      peers: [
        { id: 'alpha', name: '台式机', hostname: '', os: '', online: true },
        { id: 'beta', name: '离线机', hostname: '', os: '', online: false },
        { id: 'gamma', name: '在线机', hostname: '', os: '', online: true },
      ],
    }));
    const byId = Object.fromEntries(e.remotes.map((r) => [r.id, r]));
    assert.equal(byId.beta.online, false);
    assert.equal(byId.beta.selectable, false, '离线机器不可选');
    assert.equal(byId.gamma.selectable, true);
  });

  test('当前机器不在 peers 清单里 → current.name 回退到 self id', () => {
    const e = relayLocationEntries(redactStatus({ self: 'gamma', peers: [] }));
    assert.equal(e.hasRelay, true);
    assert.equal(e.current.known, false);
    assert.equal(e.current.name, 'gamma');
  });

  test('当前机器自身不出现在 remotes 里（不列自己）', () => {
    const e = relayLocationEntries(redactStatus({
      self: 'alpha',
      peers: [{ id: 'alpha', name: 'A', hostname: '', os: '', online: true }],
    }));
    assert.equal(e.remotes.length, 0);
  });
});
