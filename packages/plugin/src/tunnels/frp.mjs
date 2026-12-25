// frp 适配器（fatedier/frp，Apache-2.0）——唯一的隧道工具，按「最简体验」设计：
//
// 配置只三个字段：serverAddr（可带端口，缺省 7000）、token、remotePort（选填，
// 留空 = frps 随机分配，实际端口由 admin API 自动发现并补出公网 URL）。
//
// 三层验证（tunnel.validate 端点，启动前把问题全暴露出来）：
//   1. 配置合法性（buildFrpcToml 纯函数 + frpc verify 子命令，旧版没有则跳过）
//   2. 真实登录：用一次性探针配置（loginFailExit=true，失败即退）真实连一次 frps，
//      确认地址可达、token 有效、TLS 兼容
//   3. 代理就绪：从 frpc admin API（127.0.0.1:<admin>/api/status）确认 proxy
//      running 并拿到实际 remotePort —— remotePort 被占/冲突在这一步现形
//
// 正式运行：loginFailExit=false + 插件侧退避守护（TunnelManager）；frps 暂时不可达时
// frpc 自身无限重试，进程崩溃/被杀由 manager 按红线重启。
// webServer（admin）端口写入配置便于排障（curl 127.0.0.1:<admin>/api/status）。

import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveBin } from './resolve-bin.mjs';
import { downloadFrpc } from './frp-install.mjs';

const TOOL = 'frpc';
const PROXY_NAME = 'dsh-relay';
const LOGIN_TIMEOUT_MS = 15_000;   // 探针：等待登录成功的上限
const PROXY_TIMEOUT_MS = 6_000;    // 探针：登录成功后等待 proxy running 的上限

function tomlStr(v) { return JSON.stringify(String(v ?? '')); }

/**
 * 解析 frps 地址：支持 `host`、`host:port`、`[ipv6]:port`，容忍误粘贴的 http(s):// 前缀。
 * 纯函数，单测覆盖。 @returns {{host:string, port:number}}
 */
export function parseServerAddr(value) {
  let v = String(value ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!v) throw new Error('请填写 frps 服务器地址 | frps server address required');
  let host = v;
  let port = 7000;
  const v6 = v.match(/^\[([^\]]+)\](?::(\d+))?$/);
  if (v6) {
    host = v6[1];
    if (v6[2]) port = Number(v6[2]);
  } else {
    const i = v.lastIndexOf(':');
    if (i > 0) {
      const p = Number(v.slice(i + 1));
      if (!Number.isInteger(p) || p < 1 || p > 65535) {
        throw new Error(`端口无效：${v.slice(i + 1)}（1-65535） | invalid port`);
      }
      host = v.slice(0, i);
      port = p;
    }
  }
  if (!host) throw new Error('请填写 frps 服务器地址 | frps server address required');
  return { host, port };
}

/** 生成 frpc.toml 内容。纯函数，单测覆盖。 */
export function buildFrpcToml({ config, localPort, adminPort, logFile }) {
  const c = config ?? {};
  const token = String(c.token ?? '').trim();
  if (!token) throw new Error('请填写 frps 鉴权 token | frps auth token required');
  // 兼容旧版分开填的 serverPort：地址本身不含端口时并入
  let addr = String(c.serverAddr ?? '').trim();
  if (addr && !addr.includes(':') && Number(c.serverPort) > 0) addr = `${addr}:${Number(c.serverPort)}`;
  const { host, port } = parseServerAddr(addr);

  const remotePort = Number(c.remotePort) > 0 ? Math.floor(Number(c.remotePort)) : 0; // 0 = frps 随机分配
  const lines = [
    `serverAddr = ${tomlStr(host)}`,
    `serverPort = ${port}`,
    `auth.token = ${tomlStr(token)}`,
    `loginFailExit = false`,
    `transport.tls.enable = ${c.tlsDisable === true ? 'false' : 'true'}`,
    `webServer.addr = "127.0.0.1"`,
    `webServer.port = ${adminPort}`,
    `log.to = ${tomlStr(logFile)}`,
    `log.level = "info"`,
    `log.maxDays = 3`,
    ``,
    `[[proxies]]`,
    `name = "${PROXY_NAME}"`,
    `type = "tcp"`,
    `localIP = "127.0.0.1"`,
    `localPort = ${localPort}`,
    `remotePort = ${remotePort}`,
  ];
  if (c.useEncryption !== false) lines.push(`transport.useEncryption = true`);
  return `${lines.join('\n')}\n`;
}

/** 从静态配置推导手机访问 URL；remotePort 留空时返回 ''，由 admin API 探测补全。 */
export function derivePublicUrl(config = {}) {
  let addr = String(config?.serverAddr ?? '').trim();
  if (addr && !addr.includes(':') && Number(config?.serverPort) > 0) addr = `${addr}:${Number(config.serverPort)}`;
  const remotePort = Number(config?.remotePort) > 0 ? Math.floor(Number(config.remotePort)) : 0;
  if (!addr || !remotePort) return '';
  try {
    const { host } = parseServerAddr(addr);
    return `http://${host}:${remotePort}`;
  } catch {
    return '';
  }
}

/** 从 frpc admin API 的 /api/status 响应提取公网 URL。纯函数，单测覆盖。 */
export function publicUrlFromAdminStatus(statusJson, config = {}) {
  const list = statusJson?.proxies;
  if (!Array.isArray(list)) return null;
  const p = list.find((x) => x?.name === PROXY_NAME) ?? list[0];
  if (!p || p.status !== 'running') return null;
  const m = String(p.remote_addr ?? '').match(/:(\d+)\s*$/);
  if (!m) return null;
  let addr = String(config?.serverAddr ?? '').trim();
  if (addr && !addr.includes(':') && Number(config?.serverPort) > 0) addr = `${addr}:${Number(config.serverPort)}`;
  try {
    const { host } = parseServerAddr(addr);
    return `http://${host}:${Number(m[1])}`;
  } catch {
    return null;
  }
}

/** 轮询一次 admin API 拿实际 remotePort（fetch 由调用方注入，失败返回 null）。 */
export async function pollPublicUrl({ adminPort, config, fetchImpl = globalThis.fetch }) {
  if (!adminPort) return null;
  try {
    const res = await fetchImpl(`http://127.0.0.1:${adminPort}/api/status`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    return publicUrlFromAdminStatus(await res.json(), config);
  } catch {
    return null;
  }
}

/** 跑一个一次性 frpc 子进程，收集输出直到 decide(content, line) 判定结束。 */
function runProbe({ bin, args, timeoutMs, decide, spawnImpl }) {
  return new Promise((res) => {
    let out = '';
    let p;
    try {
      p = spawnImpl(bin, args, { windowsHide: true });
    } catch (err) {
      res({ code: -1, out: `spawn: ${err.message}` });
      return;
    }
    let done = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { p.kill('SIGKILL'); } catch { /* 已退出 */ }
      res({ code, out });
    };
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    const onData = (d) => {
      out += d;
      if (decide(out)) finish('matched');
    };
    p.stdout?.setEncoding?.('utf8');
    p.stderr?.setEncoding?.('utf8');
    p.stdout?.on('data', onData);
    p.stderr?.on('data', onData);
    p.on('error', (err) => { out += `\n${err.message}`; finish('error'); });
    p.on('exit', (code) => { done ? null : (done = true, clearTimeout(timer), res({ code: code ?? -1, out })); });
  });
}

const LOGIN_OK_RE = /login to server success/i;

/**
 * 启动前真实验证（tunnel.validate 端点）：
 *   1. buildFrpcToml 校验配置；2. frpc verify；3. 真实登录 frps + admin API 确认 proxy running。
 * 返回 { ok, detail, url, logs }；url 为验证得到的公网地址（可能为空）。
 */
export async function validateFrp({ bin, config, localPort, dir, adminPort, spawnImpl = spawn, fetchImpl }) {
  // 1) 配置合法性（报错信息直接面向用户）
  let toml;
  try {
    toml = buildFrpcToml({ config, localPort, adminPort, logFile: join(dir, 'validate.log') });
  } catch (err) {
    return { ok: false, detail: err.message, url: '', logs: [] };
  }
  const logs = [];
  try { mkdirSync(dir, { recursive: true }); } catch (err) {
    return { ok: false, detail: `无法创建验证工作目录：${err.message}`, url: '', logs };
  }
  const tomlPath = join(dir, 'frpc-validate.toml');
  try { writeFileSync(tomlPath, toml, { mode: 0o600 }); } catch (err) {
    return { ok: false, detail: `无法写入验证配置 ${tomlPath}：${err.message}`, url: '', logs };
  }

  // 2) frpc verify（旧版没有该子命令 → 跳过不阻塞）
  const v = await runProbe({
    bin, args: ['verify', '-c', tomlPath], timeoutMs: 15_000,
    decide: () => false, // verify 没有"成功行"，等进程自然退出
    spawnImpl,
  });
  if (v.code === 'error') {
    return { ok: false, detail: `无法执行 frpc：${v.out.trim().slice(-300)}`, url: '', logs };
  }
  if (typeof v.code === 'number' && v.code !== 0) {
    return { ok: false, detail: `frpc verify 校验失败：${v.out.trim().slice(-400) || `exit ${v.code}`}`, url: '', logs: v.out.trim().split('\n').slice(-8) };
  }

  // 3) 真实登录：探针配置 loginFailExit=true（失败即退），日志进 stdout（不设 log.to）
  const probeToml = toml
    .replace(/^loginFailExit = false$/m, 'loginFailExit = true')
    .replace(/^log\.to = .*$/m, '')
    .replace(/\n{3,}/g, '\n\n');
  const probePath = join(dir, 'frpc-probe.toml');
  try { writeFileSync(probePath, probeToml, { mode: 0o600 }); } catch (err) {
    return { ok: false, detail: `无法写入探针配置：${err.message}`, url: '', logs };
  }
  const login = await runProbe({
    bin, args: ['-c', probePath], timeoutMs: LOGIN_TIMEOUT_MS,
    decide: (out) => LOGIN_OK_RE.test(out),
    spawnImpl,
  });
  if (!LOGIN_OK_RE.test(login.out)) {
    const tail = login.out.trim().split('\n').filter(Boolean).slice(-4).join('；');
    const detail = login.code === 'timeout'
      ? `无法连接 frps（${Math.round(LOGIN_TIMEOUT_MS / 1000)}s 内未登录成功）${tail ? `：${tail}` : ''}`
      : `登录 frps 失败${tail ? `：${tail}` : `（exit ${login.code}）`}`;
    return { ok: false, detail, url: '', logs: login.out.trim().split('\n').slice(-8) };
  }

  // 4) proxy 就绪 + 实际端口（remotePort 冲突在这一步现形）
  const t0 = Date.now();
  while (Date.now() - t0 < PROXY_TIMEOUT_MS) {
    const url = await pollPublicUrl({ adminPort, config, fetchImpl });
    if (url) return { ok: true, detail: '', url, logs: [] };
    await new Promise((r) => setTimeout(r, 600));
  }
  return {
    ok: false,
    detail: 'token 有效，已登录 frps；但代理未在预期时间内就绪（remotePort 可能被占用）',
    url: '',
    logs: [],
  };
}

export const frp = {
  id: 'frp',
  label: 'frp',
  wantsAdminPort: true,

  docs: {
    zh: '复用你（或朋友）已有的 frp 服务：填 frps 地址和 token 两个必填项即可，验证通过后一键启动。远程端口留空则由 frps 随机分配（自动发现）。',
    en: 'Reuse an existing frp server: just the frps address and token — validated live before start. Leave the remote port empty to let frps assign one (auto-discovered).',
    download: {
      zh: '未找到 frpc：从 frp 官方（国内源 gofrp.net，备用 GitHub Releases）下载后放进 PATH，或在高级里填写完整路径。',
      en: 'frpc not found: download from gofrp.org (or GitHub Releases), put it on PATH, or set the full path under Advanced.',
    },
    downloadUrl: 'https://gofrp.org/zh-cn/docs/download/',
  },

  resolveBin(config = {}) { return resolveBin(TOOL, config?.binPath); },

  /** 一键托管安装：机器上没有 frpc 时自动下载到 $DSH_HOME/dsh-relay/bin/（幂等）。 */
  managedInstall({ home, log, hooks } = {}) {
    return downloadFrpc({ home, ...(log ? { log } : {}), ...(hooks ? { hooks } : {}) });
  },

  /** 纯函数：产出落盘文件与启动参数（不碰文件系统，便于单测）。 */
  launch({ config = {}, localPort, dir, adminPort }) {
    const toml = buildFrpcToml({ config, localPort, adminPort, logFile: join(dir, 'frpc.log') });
    return {
      args: ['-c', join(dir, 'frpc.toml')],
      env: null,
      files: [{ path: join(dir, 'frpc.toml'), content: toml }],
    };
  },

  /** 启动前预检：frpc verify 校验配置合法性（版本过老没有 verify 时跳过并提示）。 */
  async verify({ bin, files, spawnImpl }) {
    const toml = files?.find((f) => f.path.endsWith('.toml'));
    if (!toml) return { ok: true };
    return await new Promise((res) => {
      let out = '';
      let p;
      try {
        p = spawnImpl(bin, ['verify', '-c', toml.path], { timeout: 15_000 });
      } catch (err) {
        res({ ok: false, detail: `无法执行 frpc：${err.message}` });
        return;
      }
      p.stdout?.on('data', (d) => { out += d; });
      p.stderr?.on('data', (d) => { out += d; });
      p.on('error', (err) => {
        // 旧版 frpc 没有 verify 子命令：不阻塞启动，让进程自身报错暴露问题
        res({ ok: true, note: `frpc verify 不可用（${err.message}），跳过预检` });
      });
      p.on('exit', (code) => {
        if (code === 0) res({ ok: true });
        else res({ ok: false, detail: `frpc verify 校验失败：${out.trim().slice(-400) || `exit ${code}`}` });
      });
    });
  },

  derivePublicUrl,
  pollPublicUrl,
  validate: validateFrp,
};
