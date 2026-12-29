// dsh-relay 隧道客户端：插件主动外连中继服务端，维持控制连接 + 数据连接池
// 协议见 docs/protocol.md。

import WebSocket from 'ws';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { readRelayCa } from './enrollment.mjs';

const PROTOCOL = 1;
const POOL_SIZE = 8;
const PING_INTERVAL_MS = 15_000;
const PONG_TIMEOUT_MS = 20_000;
const CTL_BACKOFF_MAX_MS = 30_000;
const DATA_BACKOFF_MAX_MS = 10_000;

/** 把用户填的服务端地址归一化为 ws:// base（无尾斜杠）。 */
export function normalizeServerUrl(input) {
  let v = String(input ?? '').trim();
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `https://${v}`;
  let u;
  try { u = new URL(v); } catch { return ''; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:' && u.protocol !== 'wss:' && u.protocol !== 'ws:') return '';
  const scheme = u.protocol === 'http:' || u.protocol === 'ws:' ? 'ws' : 'wss';
  const port = u.port ? `:${u.port}` : '';
  const path = u.pathname.replace(/\/+$/, '');
  return `${scheme}://${u.hostname}${port}${path}`;
}

/** 服务端地址 → 手机访问的公网 URL（https）。 */
export function publicUrlFromServer(input) {
  const base = normalizeServerUrl(input);
  if (!base) return '';
  try {
    const u = new URL(base.replace(/^ws/, 'http'));
    u.protocol = u.protocol === 'http:' ? 'http:' : 'https:';
    u.pathname = '/';
    return u.toString().replace(/\/$/, '/');
  } catch { return ''; }
}

/**
 * 本机专属访问 URL：服务端支持入口页（hello.portal）时带上 pick，
 * 扫哪台的二维码就进哪台；旧服务端 / 无 hello 快照时原样返回公网 URL。
 * @param {string} publicUrl publicUrlFromServer 的结果（可空）
 * @param {{portal?:boolean, client?:string}|null} [server] hello 快照
 */
export function relayAccessUrl(publicUrl, server) {
  const base = String(publicUrl ?? '').replace(/\/+$/, '');
  if (!base) return '';
  return server?.portal && server?.client
    ? `${base}/_/?pick=${encodeURIComponent(String(server.client))}`
    : base;
}

/** ws(s):// base → http(s):// base（HTTP API 用：enroll 等）。 */
export function httpBaseFromServer(input) {
  const base = normalizeServerUrl(input);
  return base ? base.replace(/^ws/, 'http') : '';
}

// The CA and its exact HTTPS endpoint are provisioned together on the host.
// WSS and HTTPS are equivalent here. No other scheme, port or path inherits it.
export function checkRelayScope(config, destination) {
  if (!config.caFile) return;
  const base = httpBaseFromServer(config.url);
  if (!base.startsWith('https://') || httpBaseFromServer(destination) !== base) {
    throw new Error('专用 CA 仅适用于主机预设的 Relay 地址 | CA is restricted to the configured HTTPS relay');
  }
}

/** 指数退避：base*2^n，封顶 cap，±20% 抖动。 */
function backoffMs(attempt, cap) {
  const raw = Math.min(1000 * 2 ** Math.max(0, attempt - 1), cap);
  const jitter = 0.8 + randomBytes(1)[0] / 255 * 0.4; // 0.8~1.2
  return Math.floor(raw * jitter);
}

function tokenEqualStr(a, b) { return a === b; }

const SESSION_OPS = new Set(['catalog', 'list', 'create', 'read', 'send', 'cancel']);
const validVersion = value => typeof value === 'string' && value.length <= 64
  && /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(value);
const sessionError = code => Object.assign(new Error(code), { code });
const instanceId = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);

function sessionJSON(value, limit) {
  let json;
  try { json = JSON.stringify(value); } catch { /* non-JSON input */ }
  if (!json) throw sessionError('SESSION_INVALID');
  if (Buffer.byteLength(json) > limit) throw sessionError('SESSION_TOO_LARGE');
  return JSON.parse(json);
}

function sessionResult(value) {
  const result = sessionJSON(value, 256 * 1024);
  if (result?.ok === true && Object.hasOwn(result, 'value')) return { ok: true, value: result.value };
  if (result?.ok === false && typeof result.code === 'string' && result.code.length <= 128) {
    return { ok: false, code: result.code };
  }
  throw sessionError('SESSION_INVALID');
}

/**
 * relay 隧道客户端。
 * @param {object} opts
 * @param {string} opts.serverUrl   服务端地址（host[:port] 或完整 URL）
 * @param {string} opts.token       鉴权 token
 * @param {number} opts.proxyPort   本地代理端口（数据面注入目标 127.0.0.1:proxyPort）
 * @param {(patch:object)=>void} [opts.onChange] 状态变化回调（合并进快照）
 * @param {object} [opts.identity]  身份档案（连接后上报服务端入档）
 * @param {(token:string)=>void} [opts.onRotate] 服务端轮换密钥后的持久化回调
 * @param {string} [opts.caFile]   自签/内网服务端的自定义 CA 证书路径
 * @param {Function} [opts.onSessionRequest] Validate local policy before handling a directed peer request.
 * @param {object} [opts.hooks]     测试注入：{ WebSocket, connectTcp }
 */
export class RelayClient {
  constructor({ serverUrl, token, proxyPort, onChange = () => {}, log = () => {}, identity = null, onRotate = null, onRevoked = null, caFile = '', onSessionRequest = null, native = null, hooks = {} }) {
    this.base = normalizeServerUrl(serverUrl);
    this.token = String(token ?? '');
    this.proxyPort = proxyPort;
    this.onChange = onChange;
    this.log = log;
    this.identity = identity;
    this._maintenanceVersion = validVersion(identity?.version) ? identity.version : null;
    this.onRotate = onRotate;
    this.onRevoked = onRevoked;
    const secure = this.base.startsWith('wss://') || (hooks.allowInsecureSessionTest === true
      && this.base.startsWith('ws://') && new URL(this.base).hostname === '127.0.0.1');
    this.onSessionRequest = secure && typeof onSessionRequest === 'function' ? onSessionRequest : null;
    this.native = this.onSessionRequest && this.base.startsWith('wss://') ? native : null;
    this._sessionCalls = new Map();
    this._pairCalls = new Map();
    this._sessionActive = 0;
    this._sessionView = null;
    this._sessionTimeout = Math.min(30_000, Math.max(1, hooks.sessionTimeoutMs || 30_000));
    if (caFile && !this.base.startsWith('wss://')) throw new Error('Relay CA requires WSS');
    this.wsOptions = { ca: readRelayCa(caFile) };
    this.WS = hooks.WebSocket ?? WebSocket;
    this.connectTcp = hooks.connectTcp ?? ((port, cb) => {
      const s = net.connect(port, '127.0.0.1', () => cb(null, s));
      s.once('error', (err) => cb(err, s));
      return s;
    });

    this.stopped = true;
    this.ctl = null;
    /** @type {Set<WebSocket>} */
    this.pool = new Set();
    // 【绝对红线】重连必须有界（2026-09-27 OOM 事故教训）：
    //   1. 每条连接的 error+close 会各触发一次 drop —— 必须 once 守卫，一次失败只调度一次重连；
    //   2. 退避计数挂在池级（dataAttempt/ctlAttempt），不随新建连接对象重置；
    //   3. in-flight 连接数封顶 POOL_SIZE，杜绝风暴。
    this.dataInflight = 0;
    this.dataAttempt = 0;
    this.ctlAttempt = 0;
    /** @type {Set<import('node:timers').Timeout>} 待触发的重连定时器（stop 时全部撤销） */
    this.retryTimers = new Set();
    this.ctlTimer = null;
    this.pingTimer = null;
    this.lastPong = 0;
    this.server = null; // { server, pool, phone, uptime }
    // 在线机器清单（服务端 peers 帧）：{ self, peers:[{id,name,hostname,os,online}] }
    // 老服务端不发这一帧 → 保持 null，RPC 侧做空兜底（不报错）。
    this.peers = null;
    this.phase = 'idle'; // idle | connecting | ready | reconnecting | error
    this.detail = '';
    this.startedAt = null;
    this.attempts = 0;
    this.nextRetryAt = null;
    this._snapshot = { phase: 'idle', detail: '', attempts: 0, nextRetryAt: null, server: null };
  }

  _emit(patch) {
    this._snapshot = { ...this._snapshot, ...patch };
    this.onChange(this._snapshot);
  }

  snapshot() { return { ...this._snapshot }; }

  get running() { return !this.stopped; }

  start() {
    if (!this.base || !this.token) {
      this.phase = 'error';
      this._emit({ phase: 'error', detail: '未配置服务端地址或 token | server address or token missing' });
      return;
    }
    this.stopped = false;
    this.attempts = 0;
    this.dataAttempt = 0;
    this.dataInflight = 0;
    this.startedAt = Date.now();
    this.phase = 'connecting';
    this._emit({ phase: 'connecting', detail: '连接中继服务端… | connecting to relay…', attempts: 0, nextRetryAt: null });
    this._connectCtl();
    for (let i = 0; i < POOL_SIZE; i++) this._connectData();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.ctlTimer);
    this.ctlTimer = null;
    // 撤销所有待触发的重连定时器（不撤销的话 stop 后还会漏出几条连接）
    for (const t of this.retryTimers) clearTimeout(t);
    this.retryTimers.clear();
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    try { this.ctl?.close(1000, 'stopped'); } catch { /* 忽略 */ }
    this.ctl = null;
    this._resetSessions();
    for (const ws of [...this.pool]) { try { ws.close(1000, 'stopped'); } catch { /* 忽略 */ } }
    this.pool.clear();
    this.phase = 'idle';
    this.attempts = 0;
    this.nextRetryAt = null;
    this.server = null;
    this.peers = null;
    this._emit({ phase: 'idle', detail: '', attempts: 0, nextRetryAt: null, server: null });
  }

  dispose() { this.stop(); }

  openNative(peer) {
    const r = this.sessionPeers();
    if (!this.native?.enabled() || !r?.peers.some(p=>p.id===peer.id && p.instance===peer.instance && p.native && p.mutual))
      throw sessionError('SESSION_OFFLINE');
    return new this.WS(this.base+'/__relay/native', {
      headers: {'x-relay-token':this.token,'x-relay-instance':r.instance,
        'x-relay-target':peer.id,'x-relay-target-instance':peer.instance},
      handshakeTimeout:10000, perMessageDeflate:false, maxPayload:4*1024*1024,
      ...(this.wsOptions.ca ? {ca:this.wsOptions.ca,rejectUnauthorized:true} : {}),
    });
  }

  /** Only live session-capable peers, bound to this control generation. */
  sessionPeers() {
    return this._sessionView && this.ctl?.readyState === WebSocket.OPEN
      ? structuredClone(this._sessionView) : null;
  }

  async pairDevice(request) {
    const fail = code => ({ ok: false, code });
    const ws = this.ctl;
    if (ws?.readyState !== WebSocket.OPEN || !this._sessionView) return fail('OFFLINE');
    if (!this._sessionView.pairing) return fail('UNAVAILABLE');
    let req;
    try { req = sessionJSON(request, 1024); } catch { return fail('INVALID'); }
    const fields = req?.op === 'connect' ? ['op', 'code', 'target'] :
      req?.op === 'unpair' ? ['op', 'target', 'registration'] : ['op'];
    if (!['generate', 'status', 'connect', 'cancel', 'unpair'].includes(req?.op)
        || Object.keys(req).some(k => !fields.includes(k))) return fail('INVALID');
    if (this._pairCalls.size >= 8 || ws.bufferedAmount > 2 * 1024 * 1024) return fail('BUSY');
    const nonce = randomBytes(16).toString('hex');
    return new Promise(resolve => {
      const timer = setTimeout(() => this._finishPair(nonce, fail('UNAVAILABLE')), this._sessionTimeout);
      timer.unref?.();
      this._pairCalls.set(nonce, { resolve, timer });
      try { ws.send(JSON.stringify({ type: 'session-pair', nonce, request: req })); }
      catch { this._finishPair(nonce, fail('OFFLINE')); }
    });
  }

  _finishPair(nonce, result) {
    const call = this._pairCalls.get(nonce);
    if (!call) return;
    clearTimeout(call.timer);
    this._pairCalls.delete(nonce);
    try { call.resolve(sessionResult(result)); }
    catch { call.resolve({ ok: false, code: 'INVALID' }); }
  }

  async requestSession({ id, instance, body } = {}) {
    const ws = this.ctl;
    if (!this._sessionView || ws?.readyState !== WebSocket.OPEN) throw sessionError('SESSION_DISCONNECTED');
    if (!this._knowsSessionPeer(id, instance)) throw sessionError('SESSION_OFFLINE');
    const payload = sessionJSON(body, 16 * 1024);
    if (!this._allowsSessionBody(payload, id, instance)) throw sessionError('SESSION_INVALID');
    if (this._sessionCalls.size >= 8 || ws.bufferedAmount > 2 * 1024 * 1024) throw sessionError('SESSION_BUSY');
    const nonce = randomBytes(16).toString('hex');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._finishSession(nonce, 'SESSION_TIMEOUT');
        if (this.ctl === ws && ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ type: 'session-abandon', nonce })); } catch { /* disconnect */ }
        }
      }, this._sessionTimeout);
      timer.unref?.();
      this._sessionCalls.set(nonce, { id, instance, resolve, reject, timer });
      try { ws.send(JSON.stringify({ type: 'session-request', nonce, id, instance, body: payload })); }
      catch { this._finishSession(nonce, 'SESSION_DISCONNECTED'); }
    });
  }

  _allowsSessionBody(body, id, instance) {
    if (SESSION_OPS.has(body?.op)) return true;
    return (body?.op === 'accessRequest' || body?.op === 'updateNotice') && Object.keys(body).length === 1
      && this._sessionView?.peers.some(p => p.id === id && p.instance === instance && p.maintenance === true);
  }

  _knowsSessionPeer(id, instance) {
    return this._sessionView?.peers.some(p => p.id === id && p.instance === instance);
  }

  _finishSession(nonce, error, result) {
    const call = this._sessionCalls.get(nonce);
    if (!call) return;
    clearTimeout(call.timer);
    this._sessionCalls.delete(nonce);
    if (error) return call.reject(sessionError(error));
    try { call.resolve(sessionResult(result)); }
    catch (err) { call.reject(err); }
  }

  _resetSessions() {
    // Old peers must not become legacy full-page links while reconnecting.
    this.peers = null;
    this.server = null;
    this._sessionView = null;
    this.native?.recheck();
    for (const nonce of this._sessionCalls.keys()) this._finishSession(nonce, 'SESSION_DISCONNECTED');
    for (const nonce of this._pairCalls.keys()) this._finishPair(nonce, { ok: false, code: 'OFFLINE' });
  }

  async _serveSession(ws, { from, instance, toInstance, body, ticket }) {
    if (!instanceId(ticket) || this._sessionView?.instance !== toInstance || !this._knowsSessionPeer(from, instance)) return;
    const reply = data => {
      if (this.ctl !== ws || ws.readyState !== WebSocket.OPEN || !this._knowsSessionPeer(from, instance)) return;
      try { ws.send(JSON.stringify({ type: 'session-reply', ticket, ...data })); } catch { /* disconnect */ }
    };
    if (this._sessionActive >= 8 || ws.bufferedAmount > 2 * 1024 * 1024) return reply({ error: 'SESSION_BUSY' });
    if (!this._allowsSessionBody(body, from, instance)) return reply({ error: 'SESSION_INVALID' });
    this._sessionActive++;
    try {
      const payload = sessionJSON(body, 16 * 1024);
      let result;
      try { result = await this.onSessionRequest({ from, instance, body: payload }); }
      catch { return reply({ error: 'SESSION_HANDLER_FAILED' }); }
      reply({ result: sessionResult(result) });
    } catch (err) {
      reply({ error: err.code === 'SESSION_TOO_LARGE' ? err.code : 'SESSION_INVALID' });
    } finally { this._sessionActive--; }
  }

  _receiveSession(ws, msg) {
    if (msg.type === 'session-peers') {
      if (msg.self !== this.server?.client || !instanceId(msg.instance) || !Array.isArray(msg.peers)) return;
      const maintenance = this._maintenanceVersion && instanceId(msg.registration);
      const pairing = maintenance && msg.pairing === 1;
      const peers = msg.peers.filter(p => typeof p?.id === 'string' && p.id !== msg.self && instanceId(p.instance))
        .map(({ id, instance, registration, maintenance: supported, version, mutual, native, pairing: ready }) => ({
          id, instance,
          ...(maintenance && supported === true && instanceId(registration) && validVersion(version)
            ? { registration, maintenance: true, version,
              ...(pairing && ready === true ? { pairing: true, ...(mutual === true ? { mutual: true, ...(native===true && this.native?.enabled() ? {native:true} : {}) } : {}) } : {}) } : {}),
        }));
      this._sessionView = { self: msg.self, instance: msg.instance, peers,
        ...(maintenance ? { registration: msg.registration } : {}), ...(pairing ? { pairing: true } : {}) };
      this.native?.recheck();
      for (const [nonce, call] of this._sessionCalls) {
        if (!this._knowsSessionPeer(call.id, call.instance)) this._finishSession(nonce, 'SESSION_OFFLINE');
      }
    } else if (msg.type === 'session-pair-result') {
      this._finishPair(msg.nonce, msg.result);
    } else if (msg.type === 'session-invoke') {
      void this._serveSession(ws, msg);
    } else if (msg.type === 'session-return') {
      this._finishSession(msg.nonce, msg.error, msg.result);
    }
  }

  // ---------- 控制连接 ----------
  _connectCtl() {
    if (this.stopped) return;
    let ws;
    try {
      ws = new this.WS(`${this.base}/__relay/ctl`, {
        headers: { 'x-relay-token': this.token },
        ...(this.base.startsWith('wss://') ? { rejectUnauthorized: true } : {}),
        ...(this.wsOptions.ca ? { ca: this.wsOptions.ca } : {}),
      });
    } catch (err) {
      this._ctlFail(err);
      return;
    }
    this.ctl = ws;
    let sessionEnabled = false;
    // 服务端对「带了 token 但服务端已不认识」返回 403（token-revoked）：
    // 密钥已被删除/轮换，重试一万次也不会通 —— 立刻停止全部重连并把状态置为
    // token-revoked，UI 引导用户重新申请接入（enroll）。
    // 不监听此事件时 ws 库只会给一个不带状态码的 error。
    ws.on('unexpected-response', (_req, res) => {
      const status = res?.statusCode ?? 0;
      res.resume?.();
      if (ws !== this.ctl) return;
      if (status === 403) {
        this.log('relay: token rejected by server (403 token-revoked) — stopping all retries');
        this._markTokenRevoked();
        return;
      }
      // 其他非 101 响应（如 429/5xx）走原有断线重试路径
      try { ws.terminate(); } catch { /* 忽略 */ }
    });
    ws.on('open', () => {
      if (ws !== this.ctl) return;
      this.ctlAttempt = 0;
      this.attempts = 0;
      this.nextRetryAt = null;
      this.phase = 'ready';
      this.detail = '已连接 | connected';
      this._emit({ phase: 'ready', detail: this.detail, attempts: 0, nextRetryAt: null });
      this.log('relay: control connected');
      // 心跳：ping/pong 探活
      clearInterval(this.pingTimer);
      this.lastPong = Date.now();
      this.pingTimer = setInterval(() => {
        if (Date.now() - this.lastPong > PONG_TIMEOUT_MS) {
          this.log('relay: ping timeout, reconnecting');
          try { ws.terminate(); } catch { /* 忽略 */ }
          return;
        }
        try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); } catch { /* 忽略 */ }
      }, PING_INTERVAL_MS);
      this.pingTimer.unref?.();
      // 连接成功后上报身份档案（服务端管理台展示）
      if (this.identity) {
        try { ws.send(JSON.stringify({ type: 'info', info: this.identity })); } catch { /* 忽略 */ }
      }
    });
    ws.on('message', (raw, isBinary) => {
      if (isBinary || ws !== this.ctl || this.stopped) return;
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (typeof msg?.type !== 'string') return;
      if (sessionEnabled && msg.type.startsWith('session-')) return this._receiveSession(ws, msg);
      if (msg.type === 'pong') this.lastPong = Date.now();
      else if (msg.type === 'hello') {
        this.server = { ...(this.server ?? {}), name: msg.server, protocol: msg.protocol, pool: msg.pool, client: msg.client, portal: msg.portal === true };
        if (this.onSessionRequest && msg.sessionLink === 1) {
          sessionEnabled = true;
          try {
            ws.send(JSON.stringify({ type: 'session-enable', version: 1,
              ...(this.native?.enabled() ? { native: 1 } : {}),
              ...(this._maintenanceVersion ? { maintenance: 1, pairing: 1, pluginVersion: this._maintenanceVersion } : {}),
            }));
          } catch { /* disconnect */ }
        }
      }
      else if (msg.type === 'stats') this.server = { ...this.server, phone: msg.phone, idle: msg.idle, uptime: msg.uptime };
      else if (msg.type === 'peers') {
        // 在线机器清单（服务端广播）。只含公开身份：id/name/hostname/os/online。
        // 老服务端不发这一帧 → 保持 null，RPC 侧空兜底（不报错）。
        const peers = Array.isArray(msg.peers)
          ? msg.peers.map((p) => ({
              id: String(p?.id ?? ''),
              name: String(p?.name ?? ''),
              hostname: String(p?.hostname ?? ''),
              os: String(p?.os ?? ''),
              online: p?.online === true,
            }))
          : [];
        this.peers = { self: typeof msg.self === 'string' ? msg.self : null, peers };
        // 同时挂到 server 快照上：RPC（relay.peers）只读 server 快照，
        // 不必让 service 层直接摸 RelayClient 实例。
        this.server = { ...(this.server ?? {}), peers: this.peers };
      }
      else if (msg.type === 'rotate' && typeof msg.token === 'string' && msg.token.length >= 16 && !tokenEqualStr(msg.token, this.token)) {
        // 服务端轮换密钥：持久化新密钥并用它重建全部连接（旧 token 有 10 分钟宽限兜底）
        this.log('relay: server rotated token, switching credentials');
        this.token = msg.token;
        try { this.onRotate?.(msg.token); } catch { /* 持久化失败只影响下次重启后的首连 */ }
        // setImmediate 脱离当前 message 处理栈，避免在 ws 事件里同步重建
        setImmediate(() => {
          if (this.stopped) return;
          this.stop();
          this.start();
        });
      }
      if (msg.type === 'hello' || msg.type === 'stats' || msg.type === 'peers') this._emit({ server: this.server });
    });
    const drop = (err) => this._ctlFail(err ?? new Error('control connection lost'));
    // once 守卫：close 与 error 对同一连接可能各触发一次，_ctlFail 只能跑一次
    let ctlDead = false;
    const dropOnce = (err) => { if (ctlDead || this.ctl !== ws) return; ctlDead = true; drop(err); };
    ws.on('close', () => dropOnce());
    ws.on('error', dropOnce);
  }

  _ctlFail(err) {
    if (this.stopped) return;
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    try { this.ctl?.removeAllListeners?.(); this.ctl?.close(); } catch { /* 忽略 */ }
    this.ctl = null;
    this._resetSessions();
    for (const ws of [...this.pool]) { try { ws.close(); } catch { /* 忽略 */ } }
    // 池连接自己有退避重连；这里只管控制连接
    this.ctlAttempt += 1;
    this.attempts = this.ctlAttempt;
    const delay = backoffMs(this.ctlAttempt, CTL_BACKOFF_MAX_MS);
    this.nextRetryAt = Date.now() + delay;
    this.phase = 'reconnecting';
    this.detail = `连接断开，${(delay / 1000).toFixed(0)}s 后第 ${this.ctlAttempt} 次重试 | retry #${this.ctlAttempt} in ${(delay / 1000).toFixed(0)}s`;
    this._emit({ phase: 'reconnecting', detail: this.detail, attempts: this.ctlAttempt, nextRetryAt: this.nextRetryAt });
    this.log(`relay: ${err.message ?? err}; retry in ${delay}ms`);
    clearTimeout(this.ctlTimer);
    this.ctlTimer = setTimeout(() => this._connectCtl(), delay);
    this.ctlTimer.unref?.();
  }

  /** 服务端 403（token-revoked）：密钥已被删除/轮换。停止一切重连，交还控制权给用户。 */
  _markTokenRevoked() {
    if (this.stopped || this.phase === 'token-revoked') return;
    this.stopped = true; // 与 stop() 同级：清掉全部定时器与连接，且阻断后续 start
    clearTimeout(this.ctlTimer);
    this.ctlTimer = null;
    for (const t of this.retryTimers) clearTimeout(t);
    this.retryTimers.clear();
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    try { this.ctl?.close(); } catch { /* 忽略 */ }
    this.ctl = null;
    this._resetSessions();
    for (const ws of [...this.pool]) { try { ws.close(); } catch { /* 忽略 */ } }
    this.pool.clear();
    this.dataInflight = 0;
    this.phase = 'token-revoked';
    this.detail = '密钥已被服务端删除或更换，请重新申请接入 | token revoked — re-enroll required';
    this.nextRetryAt = null;
    this.attempts = 0;
    this._emit({ phase: 'token-revoked', detail: this.detail, attempts: 0, nextRetryAt: null });
    this.onRevoked?.();
  }

  // ---------- 数据连接池 ----------
  _scheduleDataConnect(delay) {
    if (this.stopped) return;
    // 确定性轮转散布：多条连接同时到达退避封顶时会在同一秒聚簇（worst-case 实测 4~5 次/秒），
    // 轮转 +0/0.7/1.4/2.1/2.8s 把重连均匀错开 5 个桶
    this._spreadSeq = ((this._spreadSeq ?? 0) + 1) % 5;
    const spread = this._spreadSeq * 700;
    const t = setTimeout(() => {
      this.retryTimers.delete(t);
      this._connectData();
    }, delay + spread);
    t.unref?.();
    this.retryTimers.add(t);
  }

  _connectData() {
    if (this.stopped) return;
    if (this.phase === 'token-revoked') return; // 密钥已失效：不再打服务端
    // in-flight 封顶：杜绝任何形式的连接风暴（红线 #1/#3）
    if (this.dataInflight >= POOL_SIZE) return;
    this.dataInflight++;
    let ws;
    try {
      ws = new this.WS(`${this.base}/__relay/data`, { headers: { 'x-relay-token': this.token, ...(this.native?.enabled() ? {'x-relay-native':'1'} : {}) }, ...(this.wsOptions.ca ? { ca: this.wsOptions.ca, rejectUnauthorized: true } : {}) });
    } catch {
      this.dataInflight--;
      this.dataAttempt++;
      this._scheduleDataConnect(backoffMs(this.dataAttempt, DATA_BACKOFF_MAX_MS));
      return;
    }
    this.pool.add(ws);
    // 数据连接同样识别 403：一票否决，立即全停
    ws.on('unexpected-response', (_req, res) => {
      const status = res?.statusCode ?? 0;
      res.resume?.();
      if (status === 403) {
        this.log('relay: token rejected on data conn (403) — stopping all retries');
        this._markTokenRevoked();
      }
    });
    ws._opened = false;

    ws.on('open', () => {
      // 成功即复位池级退避（目标恢复，可以全速补池）
      ws._opened = true;
      this.dataAttempt = 0;
      this.dataInflight--;
    });

    const bind = (raw, isBinary) => {
      // 首帧文本 = 绑定帧 {bind: connId}；其后二进制 = 手机字节
      if (!isBinary) {
        let msg;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (typeof msg.bind === 'number' && !ws._consumed) {
          ws._consumed = true; // 该连接已被占用，close 时不再补池（这里马上补新）
          this._connectData();
          if ('native' in msg) {
            ws.off('message',bind);
            try {
              if (!this.native?.enabled() || !this.native.accept(ws,msg.native)) ws.terminate();
            } catch { ws.terminate(); }
            return;
          }
          this._bindLocal(ws, msg.bind);
        }
        return;
      }
      // 本地 TCP 未连上之前到达的字节先排队（绑定帧与手机首包几乎同时到达）
      if (ws._local) {
        try { ws._local.write(raw); } catch { /* 本地已断，teardown 会清 */ }
      } else {
        (ws._pending ??= []).push(raw);
      }
    };
    ws.on('message',bind);

    // once 守卫：error 与 close 各触发一次，drop 逻辑只能跑一次（红线 #1）
    let dead = false;
    const drop = () => {
      if (dead) return;
      dead = true;
      this.pool.delete(ws);
      if (ws._local) { try { ws._local.destroy(); } catch { /* 忽略 */ } ws._local = null; }
      // 没 open 过的连接必须归还 in-flight 名额，否则失败次数多了
      // dataInflight 永久涨满 → 数据池瘫痪（本bug在 NAS 实测踩中）
      if (!ws._opened) this.dataInflight = Math.max(0, this.dataInflight - 1);
      if (this.stopped) return;
      if (ws._consumed) return; // 绑定时已补过新连接
      // 退避挂在池级计数上：未成功 open 的失败逐次升级（封顶 10s），成功后复位
      this.dataAttempt++;
      this._scheduleDataConnect(backoffMs(this.dataAttempt, DATA_BACKOFF_MAX_MS));
    };
    ws.on('close', () => drop());
    ws.on('error', () => drop());
  }

  /** 绑定帧到达：向本地代理发起 TCP 并开始搬运。 */
  _bindLocal(ws, connId) {
    this.connectTcp(this.proxyPort, (err, socket) => {
      if (err || !socket) {
        this.log(`relay: local proxy connect failed for conn #${connId}: ${err?.message ?? err}`);
        try { ws.close(); } catch { /* 忽略 */ }
        return;
      }
      ws._local = socket;
      if (ws._pending?.length) {
        for (const chunk of ws._pending) { try { socket.write(chunk); } catch { /* 忽略 */ } }
        ws._pending = [];
      }
      socket.on('data', (chunk) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(chunk);
      });
      const teardown = () => {
        if (ws._local) { try { ws._local.destroy(); } catch { /* 忽略 */ } ws._local = null; }
        try { ws.close(); } catch { /* 忽略 */ }
      };
      socket.on('close', teardown);
      socket.on('error', teardown);
      ws.on('close', teardown);
    });
  }
}
