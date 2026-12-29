// dsh-relay-server：NAS 端中继服务（docs/protocol.md 的服务端实现）
//
// 职责：单一 TLS 端口上分流两类流量——
//   1. 手机流量：TLS 解密后的原始字节流 → 经 data 连接池透传给插件（纯字节搬运，零解析）
//   2. 插件通道：/__relay/ctl（控制 WS）+ /__relay/data（数据 WS 池），token 鉴权
//
// 多租户（协议 v2）：服务端持有客户端注册表 [{id, token, domain}]，每个客户端一条
// 独立 token、独立的控制连接与数据池。插件按 token 归属；手机流量按 Host 头路由到
// 对应客户端，Host 不匹配任何 domain 时落到无 domain 的默认客户端（裸 IP 兼容）。
//
// 所有状态都封装在 createRelayServer() 闭包内（支持同进程多实例，测试用）。

import tls from 'node:tls';
import http from 'node:http';
import crypto from 'node:crypto';
import net from 'node:net';
import { readFileSync, writeFileSync, renameSync, existsSync, openSync, closeSync, fsyncSync, unlinkSync } from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import { createPairing } from './pairing.mjs';

const PKG_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  } catch { return '0.0.0'; }
})();

// ---------- 配置（env 默认值；createRelayServer 可覆盖） ----------
const defaults = {
  port: Number(process.env.RELAY_PORT ?? 8443),
  host: process.env.RELAY_HOST ?? '0.0.0.0',
  clients: null, // 直接注入的注册表 [{id, token, domain?}]
  clientsFile: (process.env.RELAY_CLIENTS_FILE ?? '').trim(),
  token: (process.env.RELAY_TOKEN ?? '').trim(), // 向后兼容：单客户端部署
  tokenFile: (process.env.RELAY_TOKEN_FILE ?? '').trim(),
  adminPassword: (process.env.RELAY_ADMIN_PASSWORD ?? '').trim(), // WebUI 管理密码
  adminPasswordFile: (process.env.RELAY_ADMIN_PASSWORD_FILE ?? '').trim(),
  settingsFile: (process.env.RELAY_SETTINGS_FILE ?? '').trim(), // 管理台可改配置的持久化
  rotateDays: Number(process.env.RELAY_ROTATE_DAYS ?? 30),       // 密钥自动轮换周期（0=关）
  enrollCode: (process.env.RELAY_ENROLL_CODE ?? '').trim(),      // 非空 = 申请需邀请码
  portalPassword: (process.env.RELAY_PORTAL_PASSWORD ?? '').trim(), // 非空 = 入口页需门户密码
  tlsCert: (process.env.RELAY_TLS_CERT ?? '').trim(),
  tlsKey: (process.env.RELAY_TLS_KEY ?? '').trim(),
  poolHint: Number(process.env.RELAY_POOL_HINT ?? 8), // 建议插件维持的池大小（hello 里带给插件）
  bindWaitMs: Number(process.env.RELAY_BIND_WAIT_MS ?? 5000),
};

/** token 常量时间比较（长度不同直接否，长度本身不构成泄露）。 */
function tokenEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''), 'utf8');
  const bb = Buffer.from(String(b ?? ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** 解析并校验客户端注册表。返回 [{id, token, domain, name}]（domain 归一为小写无端口；name 为可选显示名）。 */
export function normalizeClients(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('客户端注册表为空');
  const seenId = new Set();
  const seenToken = new Set();
  const seenDomain = new Set();
  // Registration is visible to other maintenance peers. Never reuse credentials.
  const seenRegistration = new Set();
  for (const entry of raw) {
    seenRegistration.add(String(entry?.token ?? '').trim());
    if (Array.isArray(entry?.grace)) for (const pair of entry.grace) seenRegistration.add(pair?.[0]);
  }
  return raw.map((c, i) => {
    const id = String(c?.id ?? '').trim();
    const token = String(c?.token ?? '').trim();
    const domain = String(c?.domain ?? '').trim().toLowerCase().replace(/:\d+$/, '');
    const name = String(c?.name ?? '').trim().slice(0, 64);
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new Error(`clients[${i}].id 非法: "${id}"`);
    if (token.length < 16) throw new Error(`clients[${i}].token 太短（至少 16 字符）`);
    if (seenId.has(id)) throw new Error(`clients[${i}].id 重复: ${id}`);
    if (seenToken.has(token)) throw new Error(`clients[${i}].token 与其他客户端重复`);
    if (domain) {
      if (seenDomain.has(domain)) throw new Error(`clients[${i}].domain 重复: ${domain}`);
      seenDomain.add(domain);
    }
    seenId.add(id); seenToken.add(token);
    const out = { id, token, domain, name };
    if (typeof c.registration === 'string' && /^[0-9a-f]{32}$/.test(c.registration)
        && !seenRegistration.has(c.registration)) {
      out.registration = c.registration;
      seenRegistration.add(c.registration);
    }
    if (Number.isFinite(c?.issuedAt)) out.issuedAt = c.issuedAt; // 密钥签发时间（自动轮换用）
    // 旧 token 宽限期（重启后恢复，避免插件拿旧 token 被永久 401）
    if (Array.isArray(c?.grace)) {
      const now = Date.now();
      const kept = c.grace.filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]) && e[1] > now);
      if (kept.length) out.grace = kept;
    }
    return out;
  });
}

/** 从配置装配注册表：clients > clientsFile > 单 token 兼容。 */
function loadClients(cfg) {
  if (Array.isArray(cfg.clients)) return { registry: normalizeClients(cfg.clients), metadata: {} };
  if (cfg.clientsFile) {
    const raw = JSON.parse(readFileSync(cfg.clientsFile, 'utf8'));
    const { clients: list, ...metadata } = Array.isArray(raw) ? { clients: raw } : raw;
    // 准入模式允许空注册表引导启动（等第一批客户端申请进来）
    return { registry: Array.isArray(list) && !list.length ? [] : normalizeClients(list), metadata };
  }
  const token = cfg.token || (() => {
    try { return readFileSync(cfg.tokenFile, 'utf8').trim(); } catch { return ''; }
  })();
  if (!token) throw new Error('未配置任何客户端（RELAY_CLIENTS_FILE / RELAY_TOKEN）——拒绝明文裸奔启动');
  return { registry: normalizeClients([{ id: 'default', token }]), metadata: {} };
}

// Session messages share the authenticated control link, never the HTTP route or data pool.
// Only the two control sockets and an opaque ticket are retained while a call is in flight.
function createSessionRouter(options) {
  const links = new Map();
  const calls = new Map();
  const operations = new Set(['catalog', 'list', 'create', 'read', 'send', 'cancel']);
  const noticeTimes = new WeakMap(); // Host objects survive reconnects but not deregistration.
  function allowNotice(source, target, op) {
    let targets = noticeTimes.get(source.host);
    if (!targets) noticeTimes.set(source.host, targets = new WeakMap());
    let last = targets.get(target.host);
    if (!last) targets.set(target.host, last = new Map());
    const now = Date.now();
    if (now - (last.get(op) ?? -Infinity) < 60_000) return false;
    last.set(op, now);
    return true;
  }
  const fresh = () => crypto.randomBytes(16).toString('hex');
  const current = link => link && links.get(link.id) === link
    && link.host.ctl === link.ws && link.ws.readyState === WebSocket.OPEN;

  function send(link, frame) {
    if (!current(link) || link.ws.bufferedAmount > 2 * 1024 * 1024) return false;
    try { link.ws.send(JSON.stringify(frame)); return true; } catch { return false; }
  }

  const pairing = createPairing({
    ...options, online: id => {
      const peer = links.get(id);
      return !!(peer?.pairing && current(peer));
    },
  });
  const mutual = (a, b) => a.pairing && b.pairing && pairing.paired(a.host, b.host);
  const nativePair = (a, b) => current(a) && current(b) && a.native && b.native && mutual(a, b);

  // Pin both live controls. A new connection with the same id cannot inherit a stream.
  function nativeRoute(host, headers) {
    const source = links.get(host.id);
    const target = links.get(headers['x-relay-target']);
    if (!nativePair(source, target) || source.host !== host ||
        source.instance !== headers['x-relay-instance'] ||
        target.instance !== headers['x-relay-target-instance']) return null;
    return { source, target, valid: () => nativePair(source, target) };
  }

  function disableNative(host) {
    const link = links.get(host.id);
    if (link?.host === host && link.native) {
      link.native = false;
      publish();
    }
  }

  function publish() {
    options.revalidateNative();
    const online = [...links.values()].filter(current);
    for (const link of online) {
      const sent = send(link, {
        type: 'session-peers', self: link.id, instance: link.instance,
        ...(link.maintenance ? { registration: link.host.registration } : {}),
        ...(link.pairing ? { pairing: 1 } : {}),
        peers: online.filter(p => p !== link).map(p => ({
          id: p.id, instance: p.instance,
          ...(link.maintenance && p.maintenance
            ? { registration: p.host.registration, maintenance: true, version: p.version } : {}),
          ...(link.pairing && p.pairing ? { pairing: true } : {}),
          ...(mutual(link, p) ? { mutual: true } : {}),
          ...(nativePair(link, p) ? { native: true } : {}),
        })),
      });
      // Never let a congested link continue using a stale policy snapshot.
      if (!sent) link.ws.terminate();
    }
  }

  function finish(ticket, reply) {
    const call = calls.get(ticket);
    if (!call) return;
    clearTimeout(call.timer);
    calls.delete(ticket);
    if (reply) send(call.source, { type: 'session-return', nonce: call.nonce, ...reply });
  }

  function detach(host) {
    const link = links.get(host.id);
    if (!link || link.host !== host || link.ws !== host.ctl) return;
    links.delete(link.id);
    pairing.disconnect(host);
    for (const [ticket, call] of calls) {
      if (call.source === link) finish(ticket);
      else if (call.target === link) finish(ticket, { error: 'SESSION_OFFLINE' });
    }
    publish();
  }

  function request(source, { id, instance, nonce, body }) {
    if (typeof nonce !== 'string' || !/^[0-9a-f]{32}$/.test(nonce)) return;
    const fail = error => send(source, { type: 'session-return', nonce, error });
    const target = links.get(id);
    if (!current(target) || source === target || target.instance !== instance) return fail('SESSION_OFFLINE');
    const notice = body?.op === 'updateNotice' || body?.op === 'accessRequest';
    if (notice) {
      if (!source.maintenance || !target.maintenance || Object.keys(body).length !== 1) return fail('SESSION_INVALID');
    } else if (!operations.has(body?.op)) return fail('SESSION_INVALID');
    if (Buffer.byteLength(JSON.stringify(body)) > 16 * 1024) return fail('SESSION_TOO_LARGE');
    let outbound = 0, inbound = 0;
    for (const call of calls.values()) {
      if (call.source === source) {
        if (call.nonce === nonce) return;
        outbound++;
      }
      if (call.target === target) inbound++;
    }
    if (outbound >= 8 || inbound >= 8 || calls.size >= 256) return fail('SESSION_BUSY');
    if (notice && !allowNotice(source, target, body.op)) return fail('SESSION_BUSY');
    // Use a relay-generated ticket, independent of any caller-supplied identifiers.
    const ticket = fresh();
    const timer = setTimeout(() => finish(ticket, { error: 'SESSION_TIMEOUT' }), 30_000);
    timer.unref?.();
    calls.set(ticket, { source, target, nonce, timer, mutual: mutual(source, target) && !notice });
    if (!send(target, {
      type: 'session-invoke', ticket, toInstance: target.instance,
      from: source.id, instance: source.instance, body,
    })) finish(ticket, { error: 'SESSION_BUSY' });
  }

  function receive(host, ws, msg, nativeAllowed) {
    if (host.ctl !== ws || ws.readyState !== WebSocket.OPEN) return;
    const link = links.get(host.id);
    if (!link && msg.type === 'session-enable' && msg.version === 1) {
      const version = msg.pluginVersion;
      const maintenance = msg.maintenance === 1 && typeof version === 'string' && version.length <= 64
        && /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version);
      links.set(host.id, { host, ws, id: host.id, instance: fresh(), maintenance,
        native: nativeAllowed && maintenance && msg.pairing === 1 && msg.native === 1,
        pairing: maintenance && msg.pairing === 1, version: maintenance ? version : '' });
      publish();
      return;
    }
    if (!current(link) || link.ws !== ws) return;
    if (msg.type === 'session-pair') {
      if (!link.pairing || typeof msg.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(msg.nonce)) return;
      const req = msg.request;
      let result = { ok: false, code: 'INVALID' };
      const fields = req?.op === 'connect' ? ['op', 'code', 'target'] :
        req?.op === 'unpair' ? ['op', 'target', 'registration'] : ['op'];
      if (['generate', 'status', 'connect', 'cancel', 'unpair'].includes(req?.op)
          && Object.keys(req).every(k => fields.includes(k)) && Buffer.byteLength(JSON.stringify(req)) <= 1024) {
        try { result = pairing.handle(host, req); }
        catch { result = { ok: false, code: 'UNAVAILABLE' }; }
      }
      send(link, { type: 'session-pair-result', nonce: msg.nonce, result });
      return;
    }
    if (msg.type === 'session-request') return request(link, msg);
    if (msg.type === 'session-abandon') {
      for (const [ticket, call] of calls) {
        if (call.source === link && call.nonce === msg.nonce) finish(ticket);
      }
      return;
    }
    if (msg.type !== 'session-reply') return;
    const { ticket, result, error } = msg;
    if (calls.get(ticket)?.target !== link) return;
    if (['SESSION_BUSY', 'SESSION_TOO_LARGE', 'SESSION_HANDLER_FAILED', 'SESSION_INVALID'].includes(error)) {
      return finish(ticket, { error });
    }
    if (result && Buffer.byteLength(JSON.stringify(result)) > 256 * 1024) return finish(ticket, { error: 'SESSION_TOO_LARGE' });
    if (result?.ok === true && Object.hasOwn(result, 'value')) {
      return finish(ticket, { result: { ok: true, value: result.value } });
    }
    if (result?.ok === false && typeof result.code === 'string' && result.code.length <= 128) {
      return finish(ticket, { result: { ok: false, code: result.code } });
    }
    finish(ticket, { error: 'SESSION_INVALID' });
  }

  function policyChanged() {
    publish();
    for (const [ticket, call] of calls) {
      if (call.mutual && !mutual(call.source, call.target)) finish(ticket, { error: 'SESSION_OFFLINE' });
    }
  }
  return { receive, detach, policyChanged, nativeRoute, disableNative, disconnect: host => pairing.disconnect(host) };
}

export function createRelayServer(overrides = {}) {
  // Preserve the verified outer transport across the loopback HTTP bridge.
  const sessionBridges = new Set();
  const cfg = { ...defaults, ...overrides };
  const { registry, metadata } = loadClients(cfg);


  // ---------- 运行状态 ----------
  /** @type {Map<string,{id,token,domain,issuedAt,startedAt,connIdSeq,ctl,phoneConns,idleData,clientIp,identity,graceTokens}>} */
  const sessions = new Map();
  for (const c of registry) {
    sessions.set(c.id, {
      ...c,
      // No startup migration. A normal registry update persists missing generations.
      registration: c.registration ?? crypto.randomBytes(16).toString('hex'),
      issuedAt: c.issuedAt ?? Date.now(),
      startedAt: Date.now(),
      connIdSeq: 0,
      ctl: null,
      clientIp: '',
      identity: null, // 客户端上报的身份档案 {hostname,os,macs,ips,version}
      /** @type {Map<string,number>} 轮换宽限期的旧 token -> 过期时间 */
      graceTokens: new Map(Array.isArray(c.grace) ? c.grace : []),
      /** @type {Map<number,{ws:WebSocket, peer:net.Socket}>} 已绑定的手机流 */
      phoneConns: new Map(),
      /** @type {Set<WebSocket>} 空闲 data 连接 */
      idleData: new Set(),
      /** @type {number} 数据池开始为空的时刻（0=池非空）；用于识别「在线但不可用」的半死连接 */
      idleEmptySince: Date.now(),
    });
  }
  // registry 与 session 保持同一对象：轮换/改名即原地更新
  registry.length = 0;
  registry.push(...sessions.values());
  function registeredPairs(pairs) {
    if (!Array.isArray(pairs)) return [];
    const ids = new Set(registry.map(c => c.registration));
    return pairs.filter(edge => Array.isArray(edge) && edge.length === 2 && edge[0] !== edge[1]
      && ids.has(edge[0]) && ids.has(edge[1]));
  }
  let sessionPairs = registeredPairs(metadata.sessionPairs ?? cfg.sessionPairs);
  function commitPairs(next) {
    // Dropping an edge (including via admin removal) invalidates both ends'
    // outstanding codes and transient connection confirmations.
    const kept = new Set(next.map(edge => edge.join(':')));
    const affected = new Set(sessionPairs.filter(edge => !kept.has(edge.join(':'))).flat());
    sessionPairs = next;
    for (const host of registry) if (affected.has(host.registration)) sessionRouter.disconnect(host);
  }
  function savePairs(next) {
    if (cfg.clientsFile) persistClients(next);
    else commitPairs(registeredPairs(next));
    sessionRouter.policyChanged();
  }
  const nativeControls = new WeakSet();
  const nativeData = new WeakMap();
  const nativeChannels = new Set();
  const sessionRouter = createSessionRouter({
    registry: () => registry, pairs: () => sessionPairs, save: savePairs,
    revalidateNative() {
      for (const channel of nativeChannels) if (!channel.valid()) channel.abort();
    },
  });
  const state = {
    startedAt: Date.now(),
    httpPort: null, // 内部 http server（插件 WS upgrade）端口
    /** @type {Set<net.Socket>} 全部入站连接（close 时统一销毁，保证快速关停） */
    inbound: new Set(),
  };

  function log(...args) {
    console.log(new Date().toISOString(), ...args);
  }

  // ---------- 手机流量路由 ----------
  // 优先级：Host 域名匹配 → 入口页记住的选择（cookie）→ 唯一默认客户端（无 domain）。
  // 多台默认候选 / cookie 指向已删除的客户端 → 返回 null（服务端回入口页让用户选）。
  const ROUTE_COOKIE = 'dsh_relay_route';
  const routeFromCookie = (cookieHeader) => {
    const m = /(?:^|;\s*)dsh_relay_route=([A-Za-z0-9._-]{1,64})/.exec(String(cookieHeader ?? ''));
    return m ? m[1] : '';
  };
  const resolvePhoneRoute = (host, cookieHeader) => {
    const h = String(host ?? '').trim().toLowerCase().replace(/:\d+$/, '');
    if (h) {
      const byDomain = [...sessions.values()].find((s) => s.domain && s.domain === h);
      if (byDomain) return byDomain;
    }
    const picked = routeFromCookie(cookieHeader);
    if (picked) return sessions.get(picked) ?? null; // cookie 指向已删客户端 → 不许静默改道，回入口页
    const defaults = [...sessions.values()].filter((s) => !s.domain);
    return defaults.length === 1 ? defaults[0] : null;
  };
  const resolveByToken = (t) => {
    const now = Date.now();
    for (const s of sessions.values()) {
      if (tokenEqual(t, s.token)) return { s, usedGrace: false };
      // 轮换宽限期内的旧 token 仍然可用（给插件时间无感换新）
      for (const [old, until] of [...s.graceTokens]) {
        if (until < now) { s.graceTokens.delete(old); continue; }
        if (tokenEqual(t, old)) return { s, usedGrace: true };
      }
    }
    return null;
  };

  function clientStats(s) {
    return { id: s.id, connected: !!s.ctl, phone: s.phoneConns.size, idle: s.idleData.size };
  }
  function stats() {
    let phone = 0; let idle = 0;
    const clients = [];
    for (const s of sessions.values()) {
      const cs = clientStats(s);
      phone += cs.phone; idle += cs.idle;
      clients.push(cs);
    }
    return { phone, idle, uptime: Math.floor((Date.now() - state.startedAt) / 1000), clients };
  }
  function ctlSend(s, obj) {
    try { s.ctl?.send(JSON.stringify(obj)); } catch { /* 连接正断 */ }
  }

  // ---------- peers 快照（在线机器清单） ----------
  // 【红线】peers 帧会广播给**每一个**已连接的插件：只放公开身份
  // （id / 显示名 / hostname / os / 在线状态），绝不放 token / PIN / domain ——
  // 那三样是凭据，进广播等于泄露给所有机器。
  // 刻意不走 /__relay/status：那个端点免鉴权，把身份清单塞进去会扩大免鉴权枚举面。
  function peersSnapshot() {
    const out = [];
    for (const s of sessions.values()) {
      out.push({
        id: s.id,
        name: String(s.name ?? '').slice(0, 64),
        hostname: String(s.identity?.hostname ?? '').slice(0, 64),
        os: String(s.identity?.os ?? '').slice(0, 64),
        online: !!s.ctl,
      });
    }
    return out;
  }
  /** 向每个已连接的插件 ctl 推一帧 peers（self = 该插件自己的 client id）。 */
  function broadcastPeers() {
    const peers = peersSnapshot();
    let n = 0;
    for (const s of sessions.values()) {
      if (!s.ctl) continue;
      ctlSend(s, { type: 'peers', self: s.id, peers });
      n += 1;
    }
    if (n) log(`peers broadcast to ${n} plugin(s)`); // 只记条数，不落 peers 内容
  }

  // ---------- 管理面（WebUI + API，路径 /__relay/admin/*） ----------
  // 管理密码：env > 文件 > 自动生成落盘（日志打印一次）。与插件 token、手机 PIN 完全独立。
  let adminPassword = cfg.adminPassword;
  if (!adminPassword && cfg.adminPasswordFile) {
    try { adminPassword = readFileSync(cfg.adminPasswordFile, 'utf8').trim(); } catch { adminPassword = ''; }
    if (!adminPassword) {
      adminPassword = crypto.randomBytes(12).toString('base64url');
      try {
        writeFileSync(cfg.adminPasswordFile, `${adminPassword}\n`, { mode: 0o600 });
        log(`admin password generated -> ${cfg.adminPasswordFile}: ${adminPassword}`);
      } catch {
        log(`admin password (ephemeral! 无法写入 ${cfg.adminPasswordFile}): ${adminPassword}`);
      }
    }
  }
  if (!adminPassword) {
    adminPassword = crypto.randomBytes(12).toString('base64url');
    log(`admin password (ephemeral! 未配置 RELAY_ADMIN_PASSWORD[_FILE]): ${adminPassword}`);
  }
  let adminCookieValue = crypto.createHash('sha256').update(`dsh-relay-admin|${adminPassword}`).digest('hex');
  // 只有注册表来自文件时才允许页面增删（回写才有落点）
  const adminMutable = !!cfg.clientsFile;

  // ---------- 管理台可改配置（env 为默认，settings.json 可覆盖） ----------
  let settings = {
    enrollCode: cfg.enrollCode || '',
    rotateDays: Number.isFinite(cfg.rotateDays) && cfg.rotateDays >= 0 ? cfg.rotateDays : 30,
    poolHint: cfg.poolHint,
    bindWaitMs: cfg.bindWaitMs,
  };
  let settingsMutable = !!cfg.settingsFile;
  if (cfg.settingsFile) {
    try {
      const saved = JSON.parse(readFileSync(cfg.settingsFile, 'utf8'));
      if ('enrollCode' in saved) settings.enrollCode = String(saved.enrollCode ?? '');
      if (Number.isFinite(saved.rotateDays)) settings.rotateDays = Math.max(0, saved.rotateDays);
      if (Number.isFinite(saved.poolHint) && saved.poolHint >= 1 && saved.poolHint <= 64) settings.poolHint = saved.poolHint;
      if (Number.isFinite(saved.bindWaitMs) && saved.bindWaitMs >= 500 && saved.bindWaitMs <= 60_000) settings.bindWaitMs = saved.bindWaitMs;
    } catch { /* 首次没有文件 */ }
  }
  function persistSettings() {
    if (!cfg.settingsFile) throw new Error('配置不可持久化（未配置 RELAY_SETTINGS_FILE）');
    writeFileSync(`${cfg.settingsFile}.tmp`, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${cfg.settingsFile}.tmp`, cfg.settingsFile);
  }

  // ---------- 事件日志（内存环形，最多 200 条） ----------
  const events = [];
  function pushEvent(type, text) {
    events.push({ ts: Date.now(), type, text });
    if (events.length > 200) events.splice(0, events.length - 200);
  }

  // ---------- 密钥轮换（手动 + 自动；旧 token 宽限 GRACE_MS） ----------
  // 旧 token 宽限窗口：给离线/正在重连的插件留出足够时间拿到新密钥。
  // 原实现只有 10 分钟且只存内存——插件若在这 10 分钟内没连上（关机、断网、
  // 进程重启），宽限一过就永久 401，只能人工改配置。这是「过一阵就突然不能用」的根因。
  const GRACE_MS = 30 * 24 * 3600_000; // 30 天，覆盖插件任何可能的离线时长
  function rotateClient(s, reason) {
    const old = s.token;
    const token = crypto.randomBytes(24).toString('hex');
    s.token = token;
    nativeControls.delete(s.ctl);
    sessionRouter.disableNative(s);
    for (const data of s.idleData) nativeData.delete(data);
    s.issuedAt = Date.now();
    if (!tokenEqual(old, token)) {
      s.graceTokens.set(old, Date.now() + GRACE_MS);
    }
    // 通过已认证的控制通道无感推送新密钥
    ctlSend(s, { type: 'rotate', token });
    // ★ 关键修复：轮换后必须落盘。原实现只改内存 + push，
    // 容器一旦重启，registry 从 clients.json 重新读出旧 token，
    // 而插件已切到新 token → 双向都认不出，永久 401。
    let persisted = true;
    let persistErr = '';
    if (cfg.clientsFile) {
      try {
        persistClients();
      } catch (e) {
        persisted = false;
        persistErr = e?.message ?? String(e);
      }
    }
    pushEvent('rotate', `客户端 ${s.id} 密钥已轮换（${reason}）${persisted ? '' : '（落盘失败！）'}`);
    log(`token rotated for client ${s.id} (${reason})${persisted ? '' : ` [NOT PERSISTED: ${persistErr}]`}`);
    return token;
  }
  const rotateTimer = setInterval(() => {
    if (!(settings.rotateDays > 0)) return;
    const now = Date.now();
    for (const s of sessions.values()) {
      if (s.issuedAt && now - s.issuedAt > settings.rotateDays * 86_400_000) rotateClient(s, `${settings.rotateDays} 天自动轮换`);
    }
  }, 3600_000);
  rotateTimer.unref?.();

  // ---------- 准入申请（enrollment） ----------
  // 流程：插件 POST /__relay/enroll（带身份档案）→ 管理台提示 → 批准后密钥经 poll 下发。
  // 待审批只存内存（重启即失），插件 poll 到 expired 会自动重新申请——无状态孤儿。
  const ENROLL_EXPIRE_MS = 10 * 60_000;
  const ENROLL_PENDING_CAP = 8;
  /** @type {Map<string,{id,info,sourceIp,createdAt,status:'pending'|'approved'|'denied',result?:{clientId,token}}>} */
  const enrollPending = new Map();
  const enrollHits = new Map(); // 每 IP 频率限制
  function enrollRateOk(ip, max) {
    const now = Date.now();
    let rec = enrollHits.get(ip);
    if (!rec || now - rec.windowStart > 60_000) rec = { count: 0, windowStart: now };
    rec.count += 1;
    enrollHits.set(ip, rec);
    if (enrollHits.size > 2000) {
      for (const [k, v] of enrollHits) if (now - v.windowStart > 120_000) enrollHits.delete(k);
    }
    return rec.count <= max;
  }
  function sanitizeIdentity(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const str = (v, n) => String(v ?? '').slice(0, n);
    const arr = (v, n, m) => Array.isArray(v) ? v.slice(0, m).map((x) => str(x, n)).filter(Boolean) : [];
    return {
      hostname: str(raw.hostname, 64),
      os: str(raw.os, 64),
      macs: arr(raw.macs, 32, 8),
      ips: arr(raw.ips, 64, 8),
      version: str(raw.version, 32),
    };
  }
  function enrollPendingList() {
    const now = Date.now();
    const out = [];
    for (const [id, r] of [...enrollPending]) {
      if (r.status === 'pending' && now - r.createdAt > ENROLL_EXPIRE_MS) {
        enrollPending.delete(id);
        pushEvent('enroll', `申请 ${id.slice(0, 8)} 过期（${r.info?.hostname || '未知设备'}）`);
        continue;
      }
      if (r.status === 'pending') {
        const fingerprint = crypto.createHash('sha256').update(id, 'utf8').digest('hex');
        out.push({ id, fingerprint, createdAt: r.createdAt, sourceIp: r.sourceIp, info: r.info });
      }
    }
    return out;
  }

  /** 关闭某客户端的全部连接（页面删除客户端时调用）。 */
  function closeSession(s) {
    sessionRouter.detach(s);
    try { s.ctl?.close(1001, 'client removed'); } catch { /* 忽略 */ }
    for (const conn of [...s.phoneConns.values()]) {
      try { conn.ws.close(1001, 'client removed'); } catch { /* 忽略 */ }
      try { conn.peer.destroy(); } catch { /* 忽略 */ }
    }
    for (const ws of [...s.idleData]) { try { ws.close(1001, 'client removed'); } catch { /* 忽略 */ } }
    s.idleData.clear();
    s.phoneConns.clear();
    s.ctl = null;
  }

  /** 运行时应用新注册表：新增/更新/删除客户端，返回被删除的 id 列表（日志用）。 */
  function applyRegistry(nextRaw) {
    const next = normalizeClients(nextRaw);
    const nextIds = new Set(next.map((c) => c.id));
    for (const [id, s] of [...sessions]) {
      if (!nextIds.has(id)) { closeSession(s); sessions.delete(id); }
    }
    const rebuilt = [];
    for (const c of next) {
      const cur = sessions.get(c.id);
      if (cur) {
        cur.token = c.token;
        cur.domain = c.domain;
        cur.name = c.name;
        if (Number.isFinite(c.issuedAt)) cur.issuedAt = c.issuedAt;
      } else {
        sessions.set(c.id, {
          ...c,
          registration: c.registration ?? crypto.randomBytes(16).toString('hex'),
          issuedAt: c.issuedAt ?? Date.now(),
          startedAt: Date.now(),
          connIdSeq: 0,
          ctl: null,
          clientIp: '',
          identity: null,
          graceTokens: new Map(Array.isArray(c.grace) ? c.grace : []),
          phoneConns: new Map(),
          idleData: new Set(),
          idleEmptySince: Date.now(),
        });
      }
      rebuilt.push(sessions.get(c.id));
    }
    registry.length = 0;
    registry.push(...rebuilt);
  }

  /** 注册表原子回写（tmp + rename）。仅在 clientsFile 模式下可用。 */
  function persistClients(next = sessionPairs) {
    const pairs = registeredPairs(next);
    if (!cfg.clientsFile) throw new Error('注册表不可持久化（未配置 RELAY_CLIENTS_FILE）');
    const body = JSON.stringify({
      ...metadata, sessionPairs: pairs,
      clients: registry.map((c) => ({
        id: c.id, token: c.token, issuedAt: c.issuedAt, registration: c.registration,
        ...(c.domain ? { domain: c.domain } : {}),
        ...(c.name ? { name: c.name } : {}),
        // 旧 token 宽限期一并落盘，保证宿主重启后仍能认出插件手上的旧 token
        ...(c.graceTokens?.size ? { grace: [...c.graceTokens.entries()] } : {}),
      })),
    }, null, 2);
    writeRegistryFile(cfg.clientsFile, body);
    commitPairs(pairs);
  }

  // 登录失败限速（与插件 token 限速独立）
  const adminFails = new Map();
  function adminLockCheck(ip) {
    const now = Date.now();
    const rec = adminFails.get(ip);
    if (rec?.lockedUntil > now) return { locked: true, retryAfter: Math.ceil((rec.lockedUntil - now) / 1000) };
    return { locked: false, retryAfter: 0 };
  }
  function recordAdminFail(ip) {
    const now = Date.now();
    let rec = adminFails.get(ip);
    if (!rec || now - rec.windowStart > 60_000) rec = { count: 0, windowStart: now, lockedUntil: 0 };
    rec.count += 1;
    if (rec.count >= 5) rec.lockedUntil = now + 300_000; // 管理面锁更狠：5 分钟
    adminFails.set(ip, rec);
    if (adminFails.size > 1000) {
      for (const [k, v] of adminFails) if (now - v.windowStart > 600_000) adminFails.delete(k);
    }
  }

  const ADMIN_HTML = readFileSync(new URL('./admin.html', import.meta.url), 'utf8');

  function adminAuthed(req) {
    const m = /(?:^|;\s*)dsh_relay_admin=([A-Za-z0-9]+)/.exec(String(req.headers.cookie ?? ''));
    return !!m && tokenEqual(m[1], adminCookieValue);
  }
  function readBody(req, max = 64 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (d) => {
        size += d.length;
        if (size > max) { reject(new Error('body too large')); req.destroy(); return; }
        chunks.push(d);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }
  function json(res, code, obj, headers = {}) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), ...headers });
    res.end(body);
  }
  function parseJsonSafe(text) {
    try { return JSON.parse(text || '{}'); } catch { return null; }
  }
  function cloneRegistry() {
    return registry.map((c) => ({ id: c.id, token: c.token, domain: c.domain, name: c.name, issuedAt: c.issuedAt,
      registration: c.registration, grace: [...c.graceTokens] }));
  }

  async function adminRequest(req, res) {
    const url = new URL(req.url ?? '/', 'http://x');
    const p = url.pathname;
    if (p === '/__relay/admin' || p === '/__relay/admin/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(ADMIN_HTML);
      return;
    }

    // ---------- 准入申请（公开端点，无需登录；严格限速 + 可选邀请码） ----------
    if (p === '/__relay/enroll' && req.method === 'POST') {
      const ip = req.socket.remoteAddress ?? 'unknown';
      if (!enrollRateOk(`e:${ip}`, 10)) { json(res, 429, { ok: false, error: 'rate-limited' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const info = sanitizeIdentity(body?.info);
      if (!info || !info.hostname) { json(res, 400, { ok: false, error: 'bad-identity' }); return; }
      if (settings.enrollCode && !tokenEqual(String(body?.code ?? ''), settings.enrollCode)) {
        pushEvent('enroll', `申请被拒：邀请码错误（${ip}）`);
        json(res, 403, { ok: false, error: 'bad-code' });
        return;
      }
      if (enrollPendingList().length >= ENROLL_PENDING_CAP) { json(res, 429, { ok: false, error: 'pending-full' }); return; }
      const id = crypto.randomBytes(12).toString('hex');
      enrollPending.set(id, { id, info, sourceIp: ip, createdAt: Date.now(), status: 'pending' });
      pushEvent('enroll', `新接入申请：${info.hostname}（${info.os || '?'} · 来自 ${ip}）`);
      log(`enroll request from ${ip} (${info.hostname})`);
      json(res, 200, { ok: true, requestId: id });
      return;
    }
    if (p === '/__relay/enroll/poll' && req.method === 'POST') {
      const ip = req.socket.remoteAddress ?? 'unknown';
      if (!enrollRateOk(`p:${ip}`, 60)) { json(res, 429, { ok: false, error: 'rate-limited' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const r = enrollPending.get(String(body?.requestId ?? ''));
      if (!r || (r.status === 'pending' && Date.now() - r.createdAt > ENROLL_EXPIRE_MS)) {
        enrollPending.delete(String(body?.requestId ?? ''));
        json(res, 200, { ok: true, status: 'expired' });
        return;
      }
      if (r.status === 'pending') { json(res, 200, { ok: true, status: 'pending' }); return; }
      enrollPending.delete(r.id);
      if (r.status === 'approved') json(res, 200, { ok: true, status: 'approved', clientId: r.result.clientId, token: r.result.token });
      else json(res, 200, { ok: true, status: 'denied' });
      return;
    }

    if (!p.startsWith('/__relay/admin/api/')) { json(res, 404, { ok: false, error: 'not-found' }); return; }

    if (p === '/__relay/admin/api/login' && req.method === 'POST') {
      const ip = req.socket.remoteAddress ?? 'unknown';
      const lock = adminLockCheck(ip);
      if (lock.locked) { json(res, 429, { ok: false, error: 'locked', retryAfter: lock.retryAfter }); return; }
      const body = parseJsonSafe(await readBody(req));
      if (!body || !tokenEqual(String(body.password ?? ''), adminPassword)) {
        recordAdminFail(ip);
        log(`admin auth failed from ${ip}`);
        json(res, 401, { ok: false, error: 'wrong-password' });
        return;
      }
      adminFails.delete(ip);
      json(res, 200, { ok: true }, {
        'set-cookie': `dsh_relay_admin=${adminCookieValue}; Path=/__relay/admin; HttpOnly; SameSite=Strict; Max-Age=604800`,
      });
      return;
    }
    if (p === '/__relay/admin/api/logout' && req.method === 'POST') {
      json(res, 200, { ok: true }, { 'set-cookie': 'dsh_relay_admin=; Path=/__relay/admin; HttpOnly; SameSite=Strict; Max-Age=0' });
      return;
    }

    if (!adminAuthed(req)) { json(res, 401, { ok: false, error: 'unauthorized' }); return; }

    if (p === '/__relay/admin/api/overview' && req.method === 'GET') {
      json(res, 200, {
        ok: true,
        server: `dsh-relay-server/${PKG_VERSION}`,
        insecure: !buildTlsOptions(),
        mutable: adminMutable,
        settingsMutable,
        uptime: Math.floor((Date.now() - state.startedAt) / 1000),
        settings: { ...settings, enrollCodeSet: !!settings.enrollCode },
        pendingCount: enrollPendingList().length,
        clients: registry.map((c) => {
          const s = sessions.get(c.id);
          const ok = !!s?.ctl;
          // 「在线但不可用」：控制通道活着，数据池却空着并且已经空了很久。
          // 这种半死状态必须显式暴露出来，否则用户只会看到 connected=true 却拿到 503。
          const idleMs = s?.idleEmptySince ? Date.now() - s.idleEmptySince : 0;
          const degraded = ok && (s?.idleData.size ?? 0) === 0 && idleMs > 60_000;
          return {
            id: c.id,
            name: c.name || '',
            paired: registry.filter(other => other !== c && sessionPairs.some(edge =>
              edge.includes(c.registration) && edge.includes(other.registration))).map(other => other.id),
            domain: c.domain,
            connected: ok,
            degraded,
            phone: s?.phoneConns.size ?? 0,
            idle: s?.idleData.size ?? 0,
            tokenHint: `${c.token.slice(0, 6)}…`,
            issuedAt: c.issuedAt,
            rotateDays: settings.rotateDays,
            clientIp: s?.clientIp ?? '',
            startedAt: s?.startedAt,
            identity: s?.identity ?? null,
          };
        }),
      });
      return;
    }
    if (p === '/__relay/admin/api/events' && req.method === 'GET') {
      json(res, 200, { ok: true, events: events.slice(-100).reverse() });
      return;
    }
    if (p === '/__relay/admin/api/enroll/list' && req.method === 'GET') {
      json(res, 200, { ok: true, pending: enrollPendingList() });
      return;
    }
    if (p === '/__relay/admin/api/enroll/approve' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable', message: '需以 RELAY_CLIENTS_FILE 方式启动才能批准接入' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const r = enrollPending.get(String(body?.requestId ?? ''));
      if (!r || r.status !== 'pending') { json(res, 404, { ok: false, error: 'no-such-request' }); return; }
      // 客户端 id：管理员指定 > 主机名 slug > client-N；冲突自动加后缀
      let id = String(body?.clientId ?? '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) {
        id = String(r.info?.hostname ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
      }
      if (!id) id = 'client';
      let unique = id;
      for (let i = 2; sessions.has(unique); i++) unique = `${id}-${i}`.slice(0, 64);
      const token = crypto.randomBytes(24).toString('hex');
      const domain = String(body?.domain ?? '').trim();
      const prev = cloneRegistry();
      try {
        applyRegistry([...prev, { id: unique, token, domain }]);
        persistClients();
      } catch (e) {
        applyRegistry(prev);
        try { persistClients(); } catch { /* 同上 */ }
        json(res, 400, { ok: false, error: 'invalid', message: e.message });
        return;
      }
      r.status = 'approved';
      r.result = { clientId: unique, token };
      sessions.get(unique).identity = r.info; // 申请时的身份档案直接入档
      broadcastPeers(); // 新客户端入册 → 刷新在线清单（identity 已有 hostname/os）
      pushEvent('enroll', `已批准接入：${r.info?.hostname || unique} → 客户端「${unique}」`);
      log(`enroll approved: ${unique} (${r.info?.hostname})`);
      json(res, 200, { ok: true, clientId: unique });
      return;
    }
    if (p === '/__relay/admin/api/enroll/deny' && req.method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      const r = enrollPending.get(String(body?.requestId ?? ''));
      if (!r || r.status !== 'pending') { json(res, 404, { ok: false, error: 'no-such-request' }); return; }
      r.status = 'denied';
      pushEvent('enroll', `已拒绝接入：${r.info?.hostname || r.sourceIp}`);
      log(`enroll denied: ${r.info?.hostname}`);
      json(res, 200, { ok: true });
      return;
    }
    if (p === '/__relay/admin/api/clients/rotate' && req.method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      const s = sessions.get(String(body?.id ?? ''));
      if (!s) { json(res, 404, { ok: false, error: 'no-such-client' }); return; }
      if (!cfg.clientsFile) { json(res, 400, { ok: false, error: 'not-mutable' }); return; }
      try { persistClients(); } catch (e) { json(res, 500, { ok: false, error: 'persist-failed', message: e.message }); return; }
      rotateClient(s, '管理员手动轮换');
      json(res, 200, { ok: true });
      return;
    }
    if (p === '/__relay/admin/api/settings' && req.method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      if (!body) { json(res, 400, { ok: false, error: 'bad-json' }); return; }
      if ('enrollCode' in body) settings.enrollCode = String(body.enrollCode ?? '').trim();
      if ('rotateDays' in body) {
        const v = Number(body.rotateDays);
        if (!Number.isFinite(v) || v < 0 || v > 3650) { json(res, 400, { ok: false, error: 'bad-rotate-days' }); return; }
        settings.rotateDays = Math.floor(v);
      }
      if ('poolHint' in body) {
        const v = Number(body.poolHint);
        if (!Number.isFinite(v) || v < 1 || v > 64) { json(res, 400, { ok: false, error: 'bad-pool-hint' }); return; }
        settings.poolHint = Math.floor(v);
      }
      if ('bindWaitMs' in body) {
        const v = Number(body.bindWaitMs);
        if (!Number.isFinite(v) || v < 500 || v > 60_000) { json(res, 400, { ok: false, error: 'bad-bind-wait' }); return; }
        settings.bindWaitMs = Math.floor(v);
      }
      if (settingsMutable) {
        try { persistSettings(); } catch (e) { json(res, 500, { ok: false, error: 'persist-failed', message: e.message }); return; }
      }
      pushEvent('settings', `管理台更新了配置（轮换=${settings.rotateDays}天，邀请码=${settings.enrollCode ? '开' : '关'}）`);
      json(res, 200, { ok: true, settings: { ...settings, enrollCodeSet: !!settings.enrollCode }, persisted: settingsMutable });
      return;
    }
    if (p === '/__relay/admin/api/password' && req.method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      if (!body || !tokenEqual(String(body.current ?? ''), adminPassword)) { json(res, 401, { ok: false, error: 'wrong-password' }); return; }
      const next = String(body.next ?? '');
      if (next.length < 8) { json(res, 400, { ok: false, error: 'too-short', message: '新密码至少 8 位' }); return; }
      adminPassword = next;
      adminCookieValue = crypto.createHash('sha256').update(`dsh-relay-admin|${adminPassword}`).digest('hex');
      let persisted = false;
      if (cfg.adminPasswordFile) {
        try { writeFileSync(cfg.adminPasswordFile, `${adminPassword}\n`, { mode: 0o600 }); persisted = true; } catch { /* 只读盘 */ }
      }
      pushEvent('settings', '管理员密码已修改');
      json(res, 200, { ok: true, persisted });
      return;
    }
    if (p === '/__relay/admin/api/clients/add' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable', message: '需以 RELAY_CLIENTS_FILE 方式启动才能在页面增删客户端' }); return; }
      const body = parseJsonSafe(await readBody(req));
      if (!body) { json(res, 400, { ok: false, error: 'bad-json' }); return; }
      const id = String(body.id ?? '').trim();
      const domain = String(body.domain ?? '').trim();
      const token = crypto.randomBytes(24).toString('hex');
      const prev = cloneRegistry();
      try {
        applyRegistry([...prev, { id, token, domain }]);
        persistClients();
      } catch (e) {
        applyRegistry(prev);
        try { persistClients(); } catch { /* 回写失败保持旧盘上内容即可 */ }
        json(res, 400, { ok: false, error: 'invalid', message: e.message });
        return;
      }
      log(`admin: client "${id}" added (domain=${domain || '(default 裸IP)'})`);
      pushEvent('clients', `管理员创建客户端「${id}」${domain ? `（域名 ${domain}）` : '（默认·裸IP）'}`);
      broadcastPeers(); // 注册表变了 → 刷新在线清单
      json(res, 200, { ok: true, token }); // token 只在这里完整返回一次
      return;
    }
    if (p === '/__relay/admin/api/clients/unpair' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const client = sessions.get(body?.id);
      if (!client) { json(res, 404, { ok: false, error: 'no-such-client' }); return; }
      if (body.issuedAt !== undefined && body.issuedAt !== client.issuedAt) {
        json(res, 409, { ok: false, error: 'stale-client' }); return;
      }
      try { savePairs(sessionPairs.filter(edge => !edge.includes(client.registration))); }
      catch { json(res, 500, { ok: false, error: 'persist-failed' }); return; }
      pushEvent('clients', `管理员已将「${client.id}」移出会话配对`);
      json(res, 200, { ok: true });
      return;
    }
    if (p === '/__relay/admin/api/clients/domain' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable', message: '需以 RELAY_CLIENTS_FILE 方式启动才能修改域名' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const s = sessions.get(String(body?.id ?? ''));
      if (!s) { json(res, 404, { ok: false, error: 'no-such-client' }); return; }
      const domain = String(body?.domain ?? '').trim().toLowerCase().replace(/:\d+$/, '');
      const prev = cloneRegistry();
      try {
        applyRegistry(prev.map((c) => (c.id === s.id ? { ...c, domain } : c)));
        persistClients();
      } catch (e) {
        applyRegistry(prev);
        json(res, 400, { ok: false, error: 'invalid', message: e.message });
        return;
      }
      pushEvent('clients', `客户端「${s.id}」域名改为 ${domain || '（默认·裸IP）'}`);
      json(res, 200, { ok: true });
      return;
    }
    if (p === '/__relay/admin/api/clients/rename' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable', message: '需以 RELAY_CLIENTS_FILE 方式启动才能修改显示名' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const s = sessions.get(String(body?.id ?? ''));
      if (!s) { json(res, 404, { ok: false, error: 'no-such-client' }); return; }
      const name = String(body?.name ?? '').trim().slice(0, 64);
      const prev = cloneRegistry();
      try {
        applyRegistry(prev.map((c) => (c.id === s.id ? { ...c, name } : c)));
        persistClients();
      } catch (e) {
        applyRegistry(prev);
        json(res, 500, { ok: false, error: 'persist-failed', message: e.message });
        return;
      }
      log(`admin: client "${s.id}" renamed to "${name || '(id)'}"`);
      pushEvent('clients', name ? `客户端「${s.id}」显示名改为「${name}」` : `客户端「${s.id}」显示名已清除（回退用 ID）`);
      broadcastPeers(); // 显示名变了 → 刷新在线清单
      json(res, 200, { ok: true, name });
      return;
    }
    if (p === '/__relay/admin/api/clients/remove' && req.method === 'POST') {
      if (!adminMutable) { json(res, 400, { ok: false, error: 'not-mutable', message: '需以 RELAY_CLIENTS_FILE 方式启动才能在页面增删客户端' }); return; }
      const body = parseJsonSafe(await readBody(req));
      const id = String(body?.id ?? '');
      if (registry.length <= 1) { json(res, 400, { ok: false, error: 'last-client', message: '至少保留一个客户端' }); return; }
      if (!sessions.has(id)) { json(res, 404, { ok: false, error: 'no-such-client' }); return; }
      const prev = cloneRegistry();
      try {
        applyRegistry(prev.filter((c) => c.id !== id));
        persistClients();
      } catch (e) {
        applyRegistry(prev);
        json(res, 500, { ok: false, error: 'persist-failed', message: e.message });
        return;
      }
      log(`admin: client "${id}" removed`);
      pushEvent('clients', `管理员删除客户端「${id}」`);
      broadcastPeers(); // 客户端被删 → 刷新在线清单
      json(res, 200, { ok: true });
      return;
    }
    json(res, 404, { ok: false, error: 'not-found' });
  }

  // ---------- token 失败限速（按真实来源 IP） ----------
  // 经 openresty/nginx 反代时 socket.remoteAddress 恒为 127.0.0.1：一台设备错
  // 几次就会把「所有外部客户端共用的这个 IP」锁住，正常客户端全部连坐 429。
  // 因此信任内网/回环来源带来的 X-Real-IP（公网请求无法伪造：反代进内网前已被
  // 覆盖为真实来源），公网直连则只信 socket 本身。
  const TRUSTED_PROXY = new net.BlockList();
  TRUSTED_PROXY.addSubnet('127.0.0.0', 8);
  TRUSTED_PROXY.addSubnet('10.0.0.0', 8);
  TRUSTED_PROXY.addSubnet('172.16.0.0', 12);
  TRUSTED_PROXY.addSubnet('192.168.0.0', 16);
  TRUSTED_PROXY.addSubnet(new net.SocketAddress({ address: 'fc00::1', family: 'ipv6' }), 7);
  TRUSTED_PROXY.addSubnet(new net.SocketAddress({ address: '::1', family: 'ipv6' }), 128);
  function clientRealIp(socket, headers) {
    const sock = socket.remoteAddress ?? 'unknown';
    try {
      // 注意：Node 的 BlockList.check 对 IPv6 字符串会误判 false，必须传 SocketAddress
      const addr = sock.includes(':') && sock.includes('/') === false && sock.includes('.') === false
        ? new net.SocketAddress({ address: sock, family: 'ipv6' })
        : sock;
      if (sock !== 'unknown' && TRUSTED_PROXY.check(addr)) {
        const xr = String(headers?.['x-real-ip'] ?? '').trim();
        if (xr) return xr;
      }
    } catch { /* 非法地址格式按 socket 原样处理 */ }
    return sock;
  }
  const tokenFails = new Map();
  function failLockCheck(ip) {
    const now = Date.now();
    const rec = tokenFails.get(ip);
    if (rec?.lockedUntil > now) return { locked: true, retryAfter: Math.ceil((rec.lockedUntil - now) / 1000) };
    return { locked: false, retryAfter: 0 };
  }
  function recordTokenFail(ip) {
    const now = Date.now();
    let rec = tokenFails.get(ip);
    if (!rec || now - rec.windowStart > 60_000) rec = { count: 0, windowStart: now, lockedUntil: 0 };
    rec.count += 1;
    if (rec.count >= 5) rec.lockedUntil = now + 60_000;
    tokenFails.set(ip, rec);
    if (tokenFails.size > 5000) {
      for (const [k, v] of tokenFails) if (now - v.windowStart > 120_000) tokenFails.delete(k);
    }
  }

  // ---------- 插件通道（WS） ----------
  const wss = new WebSocketServer({ noServer: true });

  const controlWss = new WebSocketServer({ noServer: true, maxPayload: 260 * 1024 });
  const nativeWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  function onControl(s, ws, ip, usedGrace, sessionCapable) {
    sessionRouter.detach(s);
    log(`plugin control connected (client=${s.id})`);
    s.clientIp = ip;
    pushEvent('connect', `客户端 ${s.id} 已连接（${ip}）`);
    if (s.ctl && s.ctl.readyState === WebSocket.OPEN) {
      try { s.ctl.close(4000, 'replaced'); } catch { /* 忽略 */ }
    }
    s.ctl = ws;
    if (sessionCapable && !usedGrace) nativeControls.add(ws);
    // The plugin opens its initial pool in parallel with the control. Bind
    // early sockets once, replacing stale pool entries on a control change.
    for (const data of s.idleData) {
      const owner = nativeData.get(data);
      if (!owner) continue;
      if (!owner.ctl) owner.ctl = ws;
      else if (owner.ctl !== ws) {
        nativeData.delete(data);
        data.close(1001, 'control changed');
      }
    }
    ws.send(JSON.stringify({ type: 'hello', server: `dsh-relay-server/${PKG_VERSION}`, protocol: 1, client: s.id, pool: settings.poolHint, portal: true,
      ...(sessionCapable ? { sessionLink: 1 } : {}) }));
    // hello 之后立刻补一帧 peers（在线机器清单）——只含公开身份，不含 token/PIN/domain
    broadcastPeers();
    // 客户端还在用旧 token（轮换推送丢了）：立刻补发新密钥，形成闭环
    if (usedGrace) ctlSend(s, { type: 'rotate', token: s.token });
    ctlSend(s, { type: 'stats', ...clientStats(s) });

    ws.on('message', (raw, isBinary) => {
      if (isBinary || ws !== s.ctl) return;
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong', t: msg.t ?? 0 }));
      else if (msg?.type === 'info') {
        const next = sanitizeIdentity(msg.info);
        // 身份档案变了（hostname/os）才广播；重复的同一份 info 不刷屏
        const changed = JSON.stringify(next ?? null) !== JSON.stringify(s.identity ?? null);
        s.identity = next ?? s.identity;
        if (changed) broadcastPeers();
      } else if (sessionCapable && typeof msg?.type === 'string' && msg.type.startsWith('session-')) {
        // No raw frame forwarding or exception text on this channel.
        try { sessionRouter.receive(s, ws, msg, nativeControls.has(ws)); } catch { ws.close(1008, 'invalid session message'); }
      }
      alive = Date.now(); // 任何入站消息都算存活证据
    });

    // ★ 控制通道存活检测（原实现完全没有，是「显示在线但其实连不上」的根因）：
    // 插件异常退出、NAT 静默断链、对端掉电时，TCP 往往不会及时收到 FIN/RST，
    // ws 的 close 永远不触发 → s.ctl 一直指向死连接 → 管理台显示在线，
    // 但 idleData 早已为空，手机访问只能拿到 503 No tunnel available。
    // 这里用「协议层 ping + 入站静默超时」双保险回收。
    let alive = Date.now();
    const CONTROL_IDLE_MS = 90_000; // 3 个心跳周期无任何入站 → 判定死亡
    const heartbeat = setInterval(() => {
      if (Date.now() - alive > CONTROL_IDLE_MS) {
        log(`plugin control idle timeout (client=${s.id}) — recycling dead session`);
        try { ws.terminate(); } catch { /* 忽略 */ }
        dropOnce();
        return;
      }
      try { ws.ping(); } catch { /* 忽略 */ }
    }, 30_000);
    heartbeat.unref?.();
    ws.on('pong', () => { alive = Date.now(); });

    const drop = () => {
      clearInterval(heartbeat);

      // ★ 迟到 drop 保护：旧控制连接可能在新连接建立后才触发 close（TCP 半开、
      // 或服务端主动 terminate 导致的异步回调）。此时 s.ctl 已经指向新连接，
      // 如果继续执行下面的清理，就会把新连接刚建好的数据池和手机流全部干掉，
      // 表现为「刚连上就被踢」，客户端只能不停重连 —— 用户看到的就是时好时坏。
      if (s.ctl !== ws) {
        log(`plugin control stale drop ignored (client=${s.id})`);
        return;
      }
      sessionRouter.detach(s);
      s.ctl = null;
      log(`plugin control lost (client=${s.id})`);
      pushEvent('disconnect', `客户端 ${s.id} 连接断开`);
      // 控制连接没了：该客户端已绑定手机流的对端已死，全部关闭（浏览器会自动重试）
      for (const conn of [...s.phoneConns.values()]) {
        try { conn.ws.close(1001, 'plugin offline'); } catch { /* 忽略 */ }
        try { conn.peer.destroy(); } catch { /* 忽略 */ }
      }
      for (const ws2 of [...s.idleData]) { try { ws2.close(1001, 'plugin offline'); } catch { /* 忽略 */ } }
      s.idleData.clear();
      broadcastPeers(); // 有机器下线 → 刷新在线清单（该机 online 变 false）
    };
    // once 守卫：close/error 对同一连接各触发一次，drop 只能执行一次
    let ctlDropped = false;
    const dropOnce = () => { if (ctlDropped) return; ctlDropped = true; drop(); };
    ws.on('close', dropOnce);
    ws.on('error', dropOnce);
  }

  function onDataSocket(s, ws) {
    s.idleData.add(ws);
    s.idleEmptySince = 0; // 池非空
    const gone = () => {
      s.idleData.delete(ws);
      if (s.idleData.size === 0 && !s.idleEmptySince) s.idleEmptySince = Date.now();
    };
    ws.on('close', gone);
    ws.on('error', () => { try { ws.close(); } catch { /* 忽略 */ } });
    // 数据连接同样需要存活检测：NAT 静默断链时 close 不一定触发，
    // 死连接会占着池子，让手机上来的流量被绑到死 socket 上（表现为页面卡住不返回）。
    let alive = Date.now();
    const hb = setInterval(() => {
      if (Date.now() - alive > 90_000) { try { ws.terminate(); } catch { /* 忽略 */ } gone(); return; }
      try { ws.ping(); } catch { /* 忽略 */ }
    }, 30_000);
    hb.unref?.();
    ws.on('pong', () => { alive = Date.now(); });
    ws.on('close', () => clearInterval(hb));
  }

  function handleUpgrade(req, socket, head) {
    const url = (req.url ?? '').split('?')[0];
    const ip = clientRealIp(socket, req.headers);

    // ★ 先验 token，再查限速：密钥正确的连接无条件放行。
    // 反过来（先限速）时，一台拿错密钥的设备疯狂重试就会把共享来源 IP 锁死，
    // 连累所有正常客户端一起吃 429 —— 2026-12-08 全线「重连中」的根因。
    const resolved = resolveByToken(req.headers['x-relay-token']);
    if (!resolved) {
      const lock = failLockCheck(ip);
      if (lock.locked) {
        log(`rate-limited (locked ${lock.retryAfter}s) from ${ip} (${url})`);
        socket.write(`HTTP/1.1 429 Too Many Requests\r\nRetry-After: ${lock.retryAfter}\r\nConnection: close\r\n\r\n`);
        socket.destroy();
        return;
      }
      const hasToken = Boolean(String(req.headers['x-relay-token'] ?? '').trim());
      if (hasToken) {
        // 带了 token 但服务端不存在 → 语义 403：客户端应停止重试并重新申请接入，
        // 而不是无脑退避重连（无效 token 重试一万次也不会通）。
        recordTokenFail(ip);
        log(`token rejected (403) from ${ip} (${url})`);
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nX-Relay-Error: token-revoked\r\n\r\n');
      } else {
        log(`auth failed (no token, 401) from ${ip} (${url})`);
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      }
      socket.destroy();
      return;
    }
    const { s, usedGrace } = resolved;

    const sessionCapable = socket.remoteAddress === '127.0.0.1' && sessionBridges.has(socket.remotePort);
    if (url === '/__relay/ctl') {
      controlWss.handleUpgrade(req, socket, head, (ws) => onControl(s, ws, ip, usedGrace, sessionCapable));
    } else if (url === '/__relay/data') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        if (sessionCapable && !usedGrace && req.headers['x-relay-native'] === '1') {
          nativeData.set(ws, { ctl: s.ctl });
        }
        onDataSocket(s, ws);
      });
    } else if (url === '/__relay/native') {
      const route = sessionCapable && !usedGrace && sessionRouter.nativeRoute(s, req.headers);
      if (!route) return replyRaw(socket, 'HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      if (!nativeCapacity(route)) return replyRaw(socket, 'HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      nativeWss.handleUpgrade(req, socket, head, ws => pipeNative(ws, route));
    } else {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  }

  // 内部 http server：插件 WS upgrade + 管理 WebUI/API（嗅探后的连接经本地桥接进来）
  const internal = http.createServer((req, res) => {
    adminRequest(req, res).catch(() => {
      try { json(res, 500, { ok: false, error: 'internal' }); } catch { /* 已响应 */ }
    });
  });
  internal.on('upgrade', handleUpgrade);

  // 数据面统计推送（每客户端推自己的）
  const statsTimer = setInterval(() => {
    for (const s of sessions.values()) ctlSend(s, { type: 'stats', ...clientStats(s) });
  }, 10_000);
  statsTimer.unref?.();

  // ---------- 数据面 ----------
  async function bindDataConn(s, channel = null) {
    const take = () => {
      for (const ws of s.idleData) {
        if (ws.readyState !== WebSocket.OPEN) continue;
        if (channel && nativeData.get(ws)?.ctl !== channel.target.ws) continue;
        s.idleData.delete(ws);
        if (s.idleData.size === 0) s.idleEmptySince = Date.now(); // 池被取空，开始计空窗
        return ws;
      }
      return null;
    };
    let ws = take();
    if (ws) return ws;
    const deadline = Date.now() + cfg.bindWaitMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
      if (channel && !nativeChannels.has(channel)) return null;
      ws = take();
      if (ws) return ws;
    }
    return null;
  }

  // Pending binds count too. Allow several concurrent panes, each with its
  // own browser HTTP pool, without exhausting all other devices' capacity.
  function nativeCapacity({ source, target }) {
    if (nativeChannels.size >= 512) return false;
    let outbound = 0, inbound = 0, pair = 0;
    for (const c of nativeChannels) {
      if (c.source === source) outbound++;
      if (c.target === target) inbound++;
      if (c.source === source && c.target === target) pair++;
    }
    return outbound < 96 && inbound < 96 && pair < 24;
  }

  // The bind and ready records are the only text frames. Neither the phone
  // selector nor any caller-supplied identity is used for the target bind.
  async function pipeNative(client, channel) {
    const { source, target } = channel;
    let data;
    function end(force) {
      if (!nativeChannels.delete(channel)) return;
      for (const ws of [client, data]) {
        if (!ws) continue;
        if (force) ws.terminate();
        else ws.close();
      }
    }
    const abort = () => end(true);
    channel.abort = abort;
    nativeChannels.add(channel);
    function forward(from, to, bytes, binary) {
      if (!nativeChannels.has(channel)) return;
      if (!binary || !channel.valid() || to?.readyState !== WebSocket.OPEN ||
          bytes.length > 4 * 1024 * 1024 || to.bufferedAmount > 8 * 1024 * 1024) return abort();
      to.send(bytes, { binary: true }, err => {
        if (err) abort();
        else if (from.isPaused && to.bufferedAmount < 128 * 1024) from.resume();
      });
      if (to.bufferedAmount > 512 * 1024) from.pause();
    }
    client.on('error', abort);
    client.on('close', () => end(false));
    client.on('message', (bytes, binary) => forward(client, data, bytes, binary));
    try {
      data = await bindDataConn(target.host, channel);
      if (!nativeChannels.has(channel)) return data?.terminate();
      if (!channel.valid() || data?.readyState !== WebSocket.OPEN ||
          client.readyState !== WebSocket.OPEN) return abort();
      data.on('error', abort);
      data.on('close', () => end(false));
      data.on('message', (bytes, binary) => forward(data, client, bytes, binary));
      data.send(JSON.stringify({
        bind: ++target.host.connIdSeq,
        native: { from: source.id, instance: source.instance, toInstance: target.instance },
      }));
      client.send(JSON.stringify({ ready: 1 }));
    } catch { abort(); }
  }

  // 短响应（status/503/421）：写完即收尾。必须兜住 error——
  // 客户端 abrupt close（RST）会让 end 后的 socket 冒出无监听的 ECONNRESET，直接打崩进程
  function replyRaw(socket, text) {
    socket.on('error', () => { try { socket.destroy(); } catch { /* 忽略 */ } });
    socket.end(text, () => { try { socket.destroy(); } catch { /* 忽略 */ } });
  }

  /** 手机流量入口：原始字节流整体透传（head 为嗅探期间缓存的首包）。 */
  async function pipePhoneSocket(socket, head, s) {
    // 嗅探结束到绑定完成之间存在无监听窗口，先兜住 error 防进程崩溃
    socket.on('error', () => { try { socket.destroy(); } catch { /* 忽略 */ } });
    const connId = ++s.connIdSeq;
    const ws = await bindDataConn(s);
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      // 半死会话要立刻清掉，别让管理台继续显示「在线」
      const hadCtl = !!s.ctl;
      if (s.ctl) {
        log(`client ${s.id} has no usable data conn — marking control dead`);
        sessionRouter.detach(s);
        try { s.ctl.terminate(); } catch { /* 忽略 */ }
        s.ctl = null;
      }
      const why = hadCtl
        ? '该电脑暂时没有可用的数据通道'
        : '该电脑的隧道已掉线，正在重连';
      const body = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">`
        + `<meta name="viewport" content="width=device-width,initial-scale=1"><title>DSH Relay · 暂时不可用</title>`
        + `<style>body{font-family:system-ui,-apple-system,sans-serif;background:#f1f3f4;color:#202124;margin:0;`
        + `display:flex;min-height:100vh;align-items:center;justify-content:center}`
        + `@media (prefers-color-scheme:dark){body{background:#101418;color:#e8eaed}a{color:#8ab4f8!important}}`
        + `.box{width:min(420px,90vw);text-align:center}h1{font-size:17px;margin:0 0 10px}`
        + `p{opacity:.75;font-size:13px;line-height:1.7;margin:0 0 18px}`
        + `a{display:inline-block;padding:10px 16px;border-radius:10px;background:#1a73e8;color:#fff;text-decoration:none;font-size:13px}</style>`
        + `</head><body><div class="box"><h1>${why}</h1>`
        + `<p>这台电脑上的 DSH 插件当前不在线，或连接刚刚断开。<br>等几秒后刷新，或回到入口页换一台电脑。</p>`
        + `<a href="/_/">← 返回选择电脑</a></div></body></html>`;
      const buf = Buffer.from(body, 'utf8');
      replyRaw(socket,
        `HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/html; charset=utf-8\r\n`
        + `Cache-Control: no-store\r\nConnection: close\r\nContent-Length: ${buf.length}\r\n\r\n${body}`);
      return;
    }
    s.phoneConns.set(connId, { ws, peer: socket });
    ws.send(JSON.stringify({ bind: connId }));
    if (head?.length) ws.send(head);

    ws.on('message', (raw, isBinary) => {
      if (!isBinary) return; // 绑定后不应再有文本帧；忽略防注入
      if (!socket.destroyed) socket.write(raw);
    });
    // 手机 → 插件方向
    const onPhoneData = (chunk) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(chunk);
    };
    socket.on('data', onPhoneData);
    const teardown = () => {
      s.phoneConns.delete(connId);
      socket.off('data', onPhoneData);
      try { ws.close(); } catch { /* 忽略 */ }
      try { socket.destroy(); } catch { /* 忽略 */ }
    };
    ws.on('close', teardown);
    ws.on('error', teardown);
    socket.on('end', () => { try { ws.close(); } catch { /* 忽略 */ } });
    socket.on('error', teardown);
    socket.on('close', teardown);
  }

  // ---------- 入口页（多客户端选择器） ----------
  function escapeHtml(v) {
    return String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function portalResponse() {
    const rows = registry.map((c) => {
      const online = !!c.ctl;
      // 展示优先级：管理台设置的显示名 > 客户端上报的 hostname > 客户端 ID
      const name = c.name || c.identity?.hostname || c.id;
      const meta = [c.domain ? `域名 ${c.domain}` : '默认（裸地址直达）',
        name !== c.id ? `ID ${c.id}` : '', c.identity?.os || '', online ? '在线' : '离线']
        .filter(Boolean).join(' · ');
      const style = online ? '' : ' style="opacity:.45"';
      return `<a class="row"${style} href="/_/?pick=${encodeURIComponent(c.id)}">` +
        `<span class="dot${online ? ' on' : ''}"></span>` +
        `<span class="t"><b>${escapeHtml(name)}</b><small>${escapeHtml(meta)}</small></span></a>`;
    }).join('');
    const body = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>DSH Relay · 选择电脑</title><style>` +
      `body{font-family:system-ui,-apple-system,sans-serif;background:#f1f3f4;color:#202124;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}` +
      `@media (prefers-color-scheme:dark){body{background:#101418;color:#e8eaed}a.row{background:#1b2129!important;border-color:#2a313b!important}.t small{color:#9aa0a6!important}}` +
      `.box{width:min(420px,92vw);padding:28px 22px}.box h1{font-size:17px;margin:0 0 4px}.box p{opacity:.6;font-size:13px;margin:0 0 18px}` +
      `a.row{display:flex;gap:12px;align-items:center;background:#fff;border:1px solid #dadce0;border-radius:12px;padding:14px;margin-bottom:10px;text-decoration:none;color:inherit}` +
      `.dot{width:9px;height:9px;border-radius:50%;background:#9aa0a6;flex:none}.dot.on{background:#1e8e3e}` +
      `.t{display:flex;flex-direction:column;gap:2px;min-width:0}.t b{font-size:14px}.t small{opacity:.6;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}` +
      `</style></head><body><div class="box">` +
      `<h1>选择要访问的电脑</h1><p>选择后会记住，下次打开直接进入；随时回到本页（地址后加 /_/）可切换。</p>${rows}</div></body></html>`;
    return `HTTP/1.1 200 OK\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`;
  }

  /** 入口页切换机器：回收该来源 IP 的在途手机连接，浏览器会自动按新 cookie 重连重路由。 */
  function closePhoneConnsByIp(ip) {
    if (!ip || ip === 'unknown') return;
    for (const s of sessions.values()) {
      for (const conn of [...s.phoneConns.values()]) {
        if (conn.peer?.remoteAddress === ip) {
          try { conn.ws.close(1001, 'switched'); } catch { /* 忽略 */ }
          try { conn.peer.destroy(); } catch { /* 忽略 */ }
        }
      }
    }
  }

  // ---------- 入口页门户密码（RELAY_PORTAL_PASSWORD 非空即启用） ----------
  // 保护 /_/ 选择器与 ?pick= 专属链接：先输一次门户密码（种 30 天 cookie），
  // 再落到机器选择 / 直接进入。失败限速与独立管理面一致：60s 内 5 次 → 锁 5 分钟。
  const portalPassword = cfg.portalPassword;
  const PORTAL_COOKIE = 'dsh_relay_portal';
  const portalCookieValue = portalPassword
    ? crypto.createHash('sha256').update(`dsh-relay-portal|${portalPassword}`).digest('hex')
    : '';
  const portalFails = new Map();
  function portalLockCheck(ip) {
    const rec = portalFails.get(ip);
    if (rec?.lockedUntil > Date.now()) return { locked: true, retryAfter: Math.ceil((rec.lockedUntil - Date.now()) / 1000) };
    return { locked: false, retryAfter: 0 };
  }
  function recordPortalFail(ip) {
    const now = Date.now();
    let rec = portalFails.get(ip);
    if (!rec || now - rec.windowStart > 60_000) rec = { count: 0, windowStart: now, lockedUntil: 0 };
    rec.count += 1;
    if (rec.count >= 5) rec.lockedUntil = now + 300_000;
    portalFails.set(ip, rec);
    if (portalFails.size > 1000) {
      for (const [k, v] of portalFails) if (now - v.windowStart > 600_000) portalFails.delete(k);
    }
  }
  function portalAuthed(cookieHeader) {
    if (!portalPassword) return true; // 未配置门户密码 = 不设门（向后兼容）
    const m = new RegExp(`(?:^|;\\s*)${PORTAL_COOKIE}=([a-f0-9]{64})`).exec(String(cookieHeader ?? ''));
    return !!m && tokenEqual(m[1], portalCookieValue);
  }

  function portalLoginForm(pick, params, errMsg) {
    const hidden = [];
    if (pick) hidden.push(`<input type="hidden" name="pick" value="${escapeHtml(pick)}">`);
    for (const [k, v] of (params ?? new URLSearchParams())) {
      if (k === 'pick' || k === 'p') continue;
      hidden.push(`<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`);
    }
    const body = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>DSH Relay · 访问验证</title><style>` +
      `body{font-family:system-ui,-apple-system,sans-serif;background:#f1f3f4;color:#202124;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}` +
      `@media (prefers-color-scheme:dark){body{background:#101418;color:#e8eaed}form{background:#1b2129!important;border-color:#2a313b!important}p.err{color:#f28b82!important}}` +
      `form{width:min(320px,90vw);background:#fff;border:1px solid #dadce0;border-radius:14px;padding:26px 22px;text-align:center}` +
      `h1{font-size:16px;margin:0 0 6px}p.hint{opacity:.6;font-size:13px;margin:0 0 16px}p.err{color:#c5221f;font-size:13px;margin:0 0 10px}` +
      `input[type=password]{width:100%;box-sizing:border-box;padding:10px;font-size:16px;border:1px solid #dadce0;border-radius:8px;margin-bottom:14px}` +
      `button{width:100%;padding:10px;font-size:15px;background:#1a73e8;color:#fff;border:0;border-radius:8px}` +
      `</style></head><body>` +
      `<form method="post" action="/_/"><h1>🔒 DSH Relay</h1>` +
      `<p class="hint">此入口受访问密码保护，请输入门户密码 | This entry is protected</p>` +
      `${errMsg ? `<p class="err">${escapeHtml(errMsg)}</p>` : ''}` +
      `${hidden.join('')}` +
      `<input type="password" name="p" autocomplete="current-password" autofocus required>` +
      `<button type="submit">进入 | Enter</button></form></body></html>`;
    return `HTTP/1.1 401 Unauthorized\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`;
  }

  /** 入口页 POST 登录：嗅探只保证头部，正文在此继续收（≤4KB、3s，有界）。 */
  function readPortalBody(socket, buf) {
    return new Promise((resolve) => {
      const idx = buf.indexOf('\r\n\r\n');
      const head = (idx >= 0 ? buf.subarray(0, idx) : buf).toString('latin1');
      const cl = Math.min(Number(/content-length:[ \t]*(\d+)/i.exec(head)?.[1] ?? 0), 4096);
      let data = idx >= 0 ? buf.subarray(idx + 4) : Buffer.alloc(0);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        socket.off('data', onData);
        resolve(data.toString('utf8'));
      };
      const onData = (chunk) => {
        data = Buffer.concat([data, chunk]);
        if (data.length >= cl) finish();
      };
      const timer = setTimeout(finish, 3000);
      timer.unref?.();
      socket.on('data', onData);
      socket.once('close', finish);
      socket.once('error', finish);
      if (data.length >= cl) finish();
    });
  }

  function handlePortal(socket, buf, ip) {
    socket.on('error', () => { try { socket.destroy(); } catch { /* 忽略 */ } });
    const idx = buf.indexOf('\r\n\r\n');
    const head = (idx >= 0 ? buf.subarray(0, idx) : buf).toString('latin1');
    let target = '/';
    try {
      const m = /^([A-Z]+) (\S+)/.exec(head.split('\r\n')[0] ?? '');
      target = m?.[2] ?? '/';
    } catch { /* 保持默认 */ }
    const qIdx = target.indexOf('?');
    const params = new URLSearchParams(qIdx >= 0 ? target.slice(qIdx + 1) : '');
    const pick = params.get('pick') ?? '';
    const isPost = /^POST /i.test(head.split('\r\n')[0] ?? '');
    const cookieHeader = /^cookie:[ \t]*(.+)$/im.exec(head)?.[1] ?? '';

    // —— 门户密码门 ——
    if (!portalAuthed(cookieHeader)) {
      const lock = portalLockCheck(ip);
      if (lock.locked) {
        pushEvent('portal', `入口页密码尝试被限速（${ip}，剩余 ${lock.retryAfter}s）`);
        replyRaw(socket, `HTTP/1.1 429 Too Many Requests\r\nretry-after: ${lock.retryAfter}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
        return;
      }
      void (async () => {
        const bodyParams = new URLSearchParams(await readPortalBody(socket, buf));
        const submitted = bodyParams.get('p') ?? '';
        if (submitted && tokenEqual(submitted, portalPassword)) {
          portalFails.delete(ip);
          // pick/token 等在 POST 正文里（表单隐藏域），URL query 兜底
          const effPick = bodyParams.get('pick') || pick;
          const s = effPick ? sessions.get(effPick) : null;
          const cookies = [`${PORTAL_COOKIE}=${portalCookieValue}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`];
          let loc = '/_/';
          if (s) {
            bodyParams.delete('pick'); bodyParams.delete('p');
            const rest = bodyParams.toString();
            loc = `/${rest ? `?${rest}` : ''}`;
            cookies.push(`${ROUTE_COOKIE}=${s.id}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`);
            closePhoneConnsByIp(ip);
            pushEvent('portal', `入口页密码通过并选择客户端「${s.id}」（${ip}）`);
          } else {
            pushEvent('portal', `入口页密码通过（${ip}）`);
          }
          replyRaw(socket,
            `HTTP/1.1 303 See Other\r\nlocation: ${loc}\r\n` +
            `set-cookie: ${cookies.join('\r\nset-cookie: ')}\r\n` +
            `connection: close\r\ncontent-length: 0\r\n\r\n`);
          return;
        }
        if (submitted) {
          recordPortalFail(ip);
          pushEvent('portal', `入口页密码错误（${ip}）`);
        }
        const lock2 = portalLockCheck(ip);
        // 表单重渲染：POST 用正文参数还原隐藏域，GET 用 URL 参数
        const formParams = isPost ? bodyParams : params;
        replyRaw(socket, portalLoginForm(formParams.get('pick') ?? '', formParams, submitted ? (lock2.locked ? `尝试过于频繁，请 ${lock2.retryAfter}s 后再试` : '密码错误，请重试 | Wrong password') : ''));
      })();
      return;
    }

    // —— 已通过门户（或未启用密码）：原选择逻辑 ——
    const s = pick ? sessions.get(pick) : null;
    if (!s) {
      // 无 / 无效 pick：展示选择页
      replyRaw(socket, portalResponse());
      return;
    }
    params.delete('pick');
    const rest = params.toString();
    // 换机器：先回收同源旧连接再 303（浏览器重连时会带上新 cookie，按新选择路由）
    closePhoneConnsByIp(ip);
    pushEvent('portal', `入口页选择客户端「${s.id}」（${ip}）`);
    replyRaw(socket,
      `HTTP/1.1 303 See Other\r\nlocation: /${rest ? `?${rest}` : ''}\r\n` +
      `set-cookie: ${ROUTE_COOKIE}=${s.id}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax\r\n` +
      `connection: close\r\ncontent-length: 0\r\n\r\n`);
  }

  // ---------- 嗅探分流 ----------
  const SNIFF_MAX = 32 * 1024;
  const SNIFF_TIMEOUT_MS = 10_000;

  function sniffAndRoute(socket) {
    state.inbound.add(socket);
    socket.on('close', () => state.inbound.delete(socket));
    const ip = socket.remoteAddress ?? 'unknown';
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (route, info) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.removeListener('data', onData);
      socket.removeListener('close', onGone);
      socket.removeListener('error', onGone);
      if (route === 'relay') {
        // 插件连接：桥接到内部 http server（Node 22 的 http server 不接受
        // emit('connection') 注入的外部 socket，本地 TCP 桥接是可靠做法）
        if (state.httpPort == null) { socket.destroy(); return; }
        const up = net.connect(state.httpPort, '127.0.0.1');
        if (socket.encrypted || (overrides.allowInsecureSessionTest === true
          && cfg.host === '127.0.0.1' && socket.remoteAddress === '127.0.0.1')) {
          up.once('connect', () => {
            const port = up.localPort;
            sessionBridges.add(port);
            up.once('close', () => sessionBridges.delete(port));
          });
        }
        if (buf.length) up.write(buf);
        socket.pipe(up);
        up.pipe(socket);
        const teardown = () => { try { socket.destroy(); } catch {} try { up.destroy(); } catch {} };
        socket.on('error', teardown);
        socket.on('close', teardown);
        up.on('error', teardown);
        up.on('close', teardown);
      } else if (route === 'status') {
        const body = JSON.stringify({ ok: true, server: `dsh-relay-server/${PKG_VERSION}`, ...stats() });
        replyRaw(socket, `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`);
      } else if (route === 'portal') {
        void handlePortal(socket, buf, ip);
      } else {
        // 手机流量：域名 → 入口页 cookie → 默认客户端；都不唯一则回入口页
        const { host = '', cookie = '' } = info ?? {};
        const s = resolvePhoneRoute(host, cookie);
        if (!s) {
          // 多台候选 / 无落点 → 入口页。门户密码启用时必须先过密码（与 /_/ 同一门）
          replyRaw(socket, portalAuthed(cookie) ? portalResponse() : portalLoginForm('', new URLSearchParams(), ''));
          return;
        }
        void pipePhoneSocket(socket, buf, s);
      }
    };
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > SNIFF_MAX) return finish('phone', null);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx < 0) return;
      const head = buf.subarray(0, idx).toString('latin1');
      const reqLine = head.split('\r\n')[0] ?? '';
      const m = /^([A-Z]+) (\S+)/.exec(reqLine);
      const pathOnly = (m?.[2] ?? '').split('?')[0];
      if (pathOnly === '/__relay/status') return finish('status');
      if (pathOnly.startsWith('/__relay/')) return finish('relay');
      if (pathOnly === '/_' || pathOnly === '/_/') return finish('portal');
      const hm = /^host:[ \t]*(.+)$/im.exec(head);
      const cm = /^cookie:[ \t]*(.+)$/im.exec(head);
      return finish('phone', { host: hm?.[1] ?? '', cookie: cm?.[1] ?? '' });
    };
    const onGone = () => finish('gone');
    socket.on('data', onData);
    socket.on('close', onGone);
    socket.on('error', onGone);
    const timer = setTimeout(() => finish('phone', null), SNIFF_TIMEOUT_MS);
    timer.unref?.();
  }

  // ---------- 启动 ----------
  function buildTlsOptions() {
    if (!cfg.tlsCert || !cfg.tlsKey) return null;
    return {
      cert: readFileSync(cfg.tlsCert),
      key: readFileSync(cfg.tlsKey),
      ALPNProtocols: ['http/1.1'], // 禁 h2：明文字节流必须可透传
    };
  }

  const tlsOpts = buildTlsOptions();
  // 统一架构：外部监听器(TLS 或裸 TCP) → sniffAndRoute → 插件连接桥接进内部 http server
  const server = tlsOpts
    ? tls.createServer(tlsOpts, (socket) => sniffAndRoute(socket))
    : net.createServer({ allowHalfOpen: true }, (socket) => sniffAndRoute(socket));

  const listen = () => new Promise((resolve, reject) => {
    internal.listen(0, '127.0.0.1', () => {
      state.httpPort = internal.address().port;
      server.once('error', reject);
      server.listen(cfg.port, cfg.host, () => resolve(server.address()));
    });
  });

  return {
    server,
    insecure: !tlsOpts,
    listen,
    stats,
    /** 客户端注册表（token 已脱敏为前 6 位，仅日志/展示用） */
    clients: registry.map((c) => ({ id: c.id, domain: c.domain, tokenHint: `${c.token.slice(0, 6)}…` })),
    close: async () => {
      for (const s of [...state.inbound]) { try { s.destroy(); } catch { /* 忽略 */ } }
      clearInterval(statsTimer);
      await new Promise((r) => server.close(r));
      await new Promise((r) => internal.close(r));
    },
    _internals: { state, sessions, sniffAndRoute },
  };
}

// ---------- CLI ----------
const CLI_USAGE = `用法:
  node src/server.mjs                       启动服务（读环境变量）
  node src/server.mjs init-registrations <file>  停服后为旧客户端补全永久授权所需的登记标识
  node src/server.mjs add-client <file> <id> [domain]
                                            向注册表文件添加客户端并生成 token
  node src/server.mjs list-clients <file>   列出注册表里的客户端`;

function writeRegistryFile(file, body) {
  const tmp = `${file}.${crypto.randomBytes(12).toString('hex')}.tmp`;
  const fd = openSync(tmp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, `${body}\n`);
      fsyncSync(fd);
    } finally { closeSync(fd); }
    renameSync(tmp, file);
  } catch (err) {
    try { unlinkSync(tmp); } catch { /* retain the write error */ }
    throw err;
  }
}

function readRegistryFile(file) {
  if (!existsSync(file)) return { clients: [] };
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  return Array.isArray(raw) ? { clients: raw } : { ...raw, clients: raw.clients ?? [] };
}

async function cli(args) {
  const [cmd, ...rest] = args;
  if (cmd === 'init-registrations') {
    const [file] = rest;
    if (!file || !existsSync(file)) throw new Error('Missing registry');
    const original = readFileSync(file, 'utf8');
    const raw = JSON.parse(original);
    const entries = raw.clients ?? raw;
    const checked = entries.length === 0 && Array.isArray(entries) ? [] : normalizeClients(entries);
    let added = 0;
    for (let i = 0; i < checked.length; i++) {
      if (!checked[i].registration) {
        entries[i].registration = crypto.randomBytes(16).toString('hex');
        added++;
      }
    }
    if (readFileSync(file, 'utf8') !== original) throw new Error('Registry changed during migration');
    if (added) writeRegistryFile(file, JSON.stringify(raw, null, 2));
    console.log('Initialized registrations:', added, 'of', checked.length);
    return;
  }
  if (cmd === 'add-client') {
    const [file, id, domain] = rest;
    if (!file || !id) { console.error(CLI_USAGE); process.exit(1); }
    const reg = readRegistryFile(file);
    const token = crypto.randomBytes(24).toString('hex');
    reg.clients.push({ id, token, ...(domain ? { domain } : {}) });
    const checked = normalizeClients(reg.clients);
    reg.clients.forEach((client, i) => {
      client.registration = checked[i].registration ?? crypto.randomBytes(16).toString('hex');
    });
    writeRegistryFile(file, JSON.stringify(reg, null, 2));
    console.log(`client "${id}" added to ${file}`);
    console.log(`  token:  ${token}`);
    if (domain) console.log(`  domain: ${domain}`);
    return;
  }
  if (cmd === 'list-clients') {
    const [file] = rest;
    if (!file) { console.error(CLI_USAGE); process.exit(1); }
    const reg = readRegistryFile(file);
    const list = normalizeClients(reg.clients);
    for (const c of list) {
      console.log(`${c.id.padEnd(20)} domain=${c.domain || '(default 裸IP)'} token=${c.token.slice(0, 6)}…`);
    }
    if (list.length === 0) console.log('(empty)');
    return;
  }
  console.error(CLI_USAGE);
  process.exit(1);
}

// CLI 直接运行：node src/server.mjs [start] | add-client | list-clients
if (process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 0 && args[0] !== 'start') {
    await cli(args);
  } else {
    const relay = createRelayServer();
    relay.listen().then((addr) => {
      const ts = () => new Date().toISOString();
      console.log(ts(), `dsh-relay-server ${PKG_VERSION} listening on ${JSON.stringify(addr)} (${relay.insecure ? 'INSECURE dev mode — set RELAY_TLS_CERT/RELAY_TLS_KEY' : 'TLS'})`);
      for (const c of relay.clients) {
        console.log(ts(), `  client ${c.id} domain=${c.domain || '(default 裸IP)'} token=${c.tokenHint}`);
      }
      console.log(ts(), `plugin connect: ${relay.insecure ? 'ws' : 'wss'}://<host>:${addr.port}/__relay/ctl`);
    }).catch((err) => {
      console.error('failed to listen:', err.message);
      process.exit(1);
    });
  }
}
