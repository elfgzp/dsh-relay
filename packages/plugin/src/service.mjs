// dsh-relay 服务编排：本地代理 + relay 隧道客户端 + 外接隧道守护 + 状态聚合
//
// 依赖以静态 import 声明（构建时由 esbuild 打进 lib/index.js，插件包零运行时依赖）。

import { networkInterfaces, hostname as osHostname, platform as osPlatform, arch as osArch } from 'node:os';
import { readFileSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import QRCode from 'qrcode';
import { createHash } from 'node:crypto';
import { enrollmentTransport } from './enrollment.mjs';
import { createRelayProxy } from './proxy.mjs';
import { RelayClient, publicUrlFromServer, relayAccessUrl, httpBaseFromServer, checkRelayScope } from './relay.mjs';
import { createTunnelManager } from './tunnel.mjs';
import { getAdapter } from './tunnels/index.mjs';
import { freeLoopbackPort } from './tunnels/resolve-bin.mjs';

export function qrDataUrl(text, { width = 220, margin = 1 } = {}) {
  return QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin, width, type: 'image/png' });
}

// ---- 局域网 IPv4 探测（原创实现）----
const PRIVATE_RE = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1(?:0\d|1\d|2[0-7]))\.)/;
const PHYSICAL_RE = /^(?:wlan|wi-?fi|wireless|eth|en\d|wlp\d|以太网|有线|无线|本地连接)/i;
const VIRTUAL_RE = /(?:tailscale|zerotier|tun|tap|vpn|virtual|vmware|virtualbox|wsl|docker|vethernet|bridge)/i;

export function selectLanIPv4(interfaces) {
  const cands = [];
  for (const [name, addrs] of Object.entries(interfaces ?? {})) {
    for (const addr of addrs ?? []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const ip = addr.address;
      if (!ip || ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
      let score = 0;
      if (PRIVATE_RE.test(ip)) score += 100;
      if (PHYSICAL_RE.test(name)) score += 20;
      else if (VIRTUAL_RE.test(name)) score -= 50;
      cands.push({ ip, score, order: cands.length });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.order - b.order);
  return cands[0]?.ip ?? null;
}

function allLanCandidates() {
  const ips = [];
  for (const addrs of Object.values(networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const ip = addr.address;
      if (ip && !ip.startsWith('127.') && !ip.startsWith('169.254.') && !ips.includes(ip)) ips.push(ip);
    }
  }
  return ips;
}

/**
 * @param {object} opts
 * @param {number} opts.dshPort  DSH web 端口
 * @param {string} [opts.dshHost] DSH web 绑定地址（默认 127.0.0.1）。
 *   必须来自 ctx.webServer.host：dsh web 默认只绑具体网卡地址（如 --host 192.0.2.15），
 *   不监听 127.0.0.1 —— 写死回环会让代理连不上上游（502）。
 * @param {object} [opts.hooks]  测试注入 { createProxy, RelayClient, qrDataUrl, lanIPv4 }
 */
export function createRelayService({
  dshPort,
  dshHost = '127.0.0.1',
  port = 3082,
  home,
  hooks = {},
  getLanIpOverride = () => '',
  getLanEnabled = () => true,
  getLanAuthEnabled = () => true,
  getPins = () => ({ public: '', lan: '' }),
  isPinCustom = () => false,
  getRelayConfig = () => ({ url: '', token: '', caFile: '', enabled: false }),
  getRelayFetch = null,
  saveRelayConfig = null, // async ({ url, token }) => void：准入批准/密钥轮换时持久化
  // ---- 外接隧道模式 ----
  getTunnelConfig = () => ({ tool: 'frp', binPath: '', config: {} }),
  getTunnelInletPort = () => 0, // 0 = 用默认 3083
  saveTunnelInletPort = null,   // (actualPort) => void：注入口被占漂移后持久化实际值
  getAccessMode = () => 'relay', // 'relay' | 'tunnel' | 'lan'
  setAccessMode = null,          // (mode) => void：启动/停止时同步持久化
  pluginVersion = '',
  onRelayReady = () => {},
  onSessionRequest,
  native,
  /** dsh web 浏览器会话启动 token（实时取，issue 平台契约：GET / 首次需 ?token= 换 cookie） */
  launchToken = () => '',
  log = console,
} = {}) {
  const logInfo = (...a) => (log.info ?? log.log).call(log, ...a);
  const logWarn = (...a) => {
    // 注意：不要写 `log.warn?.(...a) ?? console.warn(...a)` —— 标准 logger.warn 返回
    // undefined，会导致每条警告双打（console 兜底再打一遍）。
    if (typeof log.warn === 'function') log.warn(...a);
    else console.warn(...a);
  };

  const createProxyFn = hooks.createProxy ?? createRelayProxy;
  const RelayClientCls = hooks.RelayClient ?? RelayClient;
  const relayFetch = getRelayFetch ?? fetch;
  const qr = hooks.qrDataUrl ?? qrDataUrl;

  let proxy = null;
  let rebinding = false;
  let client = null;
  let tunnel = null;
  let relayState = { phase: 'idle', detail: '', attempts: 0, nextRetryAt: null, server: null };
  let tunnelState = { phase: 'idle', tool: '', detail: '', publicUrl: '', attempts: 0, nextRetryAt: null, pid: null, logs: [] };
  const qrCache = new Map();
  let lanCache = null;
  // 进程级会话密钥：PIN 的登录 cookie 绑定它，DSH 重启后手机需重新输一次密码
  const sessionKey = hooks.sessionKey ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

  // 进程重启后自动恢复中继的标记（enabled 状态持久化在 settings，重启后由 index.js 调 startRelay）
  const homeDir = home ?? process.env.DSH_HOME ?? join(homedir(), '.dsh');
  const autoMarkerPath = join(homeDir, 'dsh-relay', 'relay-auto.json');
  function persistAutoMarker() {
    try {
      mkdirSync(dirname(autoMarkerPath), { recursive: true });
      writeFileSync(autoMarkerPath, JSON.stringify({ at: Date.now() }), 'utf8');
    } catch { /* 忽略 */ }
  }
  function clearAutoMarker() {
    try { rmSync(autoMarkerPath, { force: true }); } catch { /* 忽略 */ }
  }

  async function qrCached(text) {
    if (!text) return null;
    if (!qrCache.has(text)) {
      if (qrCache.size >= 8) qrCache.delete(qrCache.keys().next().value);
      qrCache.set(text, qr(text).catch(() => null));
    }
    return qrCache.get(text);
  }

  function lanIp() {
    const override = String(getLanIpOverride() ?? '').trim();
    if (override) return override;
    const now = Date.now();
    if (!lanCache || now - lanCache.at > 15_000) {
      lanCache = { at: now, ip: selectLanIPv4(networkInterfaces()) };
    }
    return lanCache.ip;
  }

  // ---------- 准入申请（客户端主动申请接入） ----------
  const ENROLL_POLL_MS = 3000;
  const ENROLL_TIMEOUT_MS = 10 * 60_000;
  let enroll = null; // {phase, serverUrl, requestId, detail, deadline, timer}

  function collectIdentity(redactNetwork = false) {
    const macs = [];
    const ips = [];
    const interfaces = redactNetwork ? [] : Object.values(networkInterfaces());
    for (const addrs of interfaces) {
      for (const addr of addrs ?? []) {
        if (addr.mac && addr.mac !== '00:00:00:00:00:00' && !macs.includes(addr.mac)) macs.push(addr.mac);
        if (addr.family === 'IPv4' && !addr.internal && !ips.includes(addr.address)) ips.push(addr.address);
      }
    }
    return {
      hostname: osHostname(),
      os: `${osPlatform()} ${osArch()}`,
      macs: macs.slice(0, 8),
      ips: ips.slice(0, 8),
      version: pluginVersion,
    };
  }

  function enrollSetState(phase, detail) {
    if (enroll) { enroll.phase = phase; enroll.detail = detail ?? ''; }
  }
  function enrollClear() {
    if (enroll?.timer) clearTimeout(enroll.timer);
    enroll = null;
  }

  /** 客户端主动申请接入：POST /__relay/enroll 后轮询直至批准/拒绝/过期。 */
  async function enrollStart(serverUrl, code = '', { onlyIfUnconfigured = false } = {}) {
    const httpBase = httpBaseFromServer(serverUrl);
    if (!httpBase) throw new Error('服务端地址无效 | invalid server address');
    const cfg = getRelayConfig();
    if (onlyIfUnconfigured && (cfg.token || client?.running || ['submitting', 'pending', 'approved'].includes(enroll?.phase))) {
      throw new Error('已有授权或正在申请，请在 DSH Relay 设置中查看 | Relay configured or enrollment in progress');
    }
    checkRelayScope(cfg, httpBase);
    const post = enrollmentTransport(httpBase, cfg.caFile, relayFetch);
    enrollClear();
    const current = { phase: 'submitting', serverUrl: httpBase, detail: '正在提交申请…', post, onlyIfUnconfigured };
    enroll = current;
    let res;
    try {
      res = await post(false, { code, info: collectIdentity(onlyIfUnconfigured || cfg.redactNetwork) });
    } catch {
      if (enroll === current) enrollSetState('error', '连接失败，请检查服务器地址和证书 | Check the relay URL and certificate');
      return;
    }
    const body = await res.json().catch(() => null);
    if (enroll !== current) return;
    if (!res.ok || !body?.ok || typeof body.requestId !== 'string' || !body.requestId) {
      const msgs = { 'bad-code': '邀请码错误', 'rate-limited': '尝试过于频繁，请稍后再试', 'pending-full': '服务端待审批队列已满', 'bad-identity': '申请被拒绝' };
      enrollSetState('error', msgs[body?.error] ?? `申请失败（${res.status}）`);
      return;
    }
    enroll.requestId = body.requestId;
    enroll.fingerprint = createHash('sha256').update(body.requestId, 'utf8').digest('hex');
    enroll.deadline = Date.now() + ENROLL_TIMEOUT_MS;
    enrollSetState('pending', '申请已提交，等待管理员在服务端管理台批准…（10 分钟内有效）');
    enrollPoll();
  }

  function enrollPoll() {
    if (!enroll || enroll.phase !== 'pending') return;
    if (Date.now() > enroll.deadline) { enrollSetState('expired', '申请已过期，请重新提交'); return; }
    const tick = async () => {
      if (!enroll || enroll.phase !== 'pending') return;
      const current = enroll;
      let body;
      try {
        const res = await current.post(true, { requestId: current.requestId });
        if (res.ok) body = await res.json();
      } catch { /* Retry transient failures until the enrollment deadline. */ }
      if (enroll !== current || current.phase !== 'pending') return;
      const status = body?.status;
      if (status === 'pending') {
        enroll.timer = setTimeout(enrollPoll, ENROLL_POLL_MS);
        enroll.timer.unref?.();
        return;
      }
      if (status === 'approved' && typeof body.token === 'string' && body.token.length >= 16) {
        const cfg = getRelayConfig();
        if (current.onlyIfUnconfigured && (cfg.token || client?.running)) {
          enrollSetState('error', '检测到新的本地授权，已保留当前设置 | Existing authorization preserved');
          return;
        }
        const serverUrl = enroll.serverUrl;
        enrollClear();
        const approved = { phase: 'approved', serverUrl, detail: '已批准，正在建立隧道…' };
        enroll = approved;
        try {
          if (!saveRelayConfig) throw new Error('无法保存配置');
          checkRelayScope(cfg, serverUrl);
          await saveRelayConfig({ url: serverUrl, token: body.token, redactNetwork: current.onlyIfUnconfigured });
          if (enroll !== approved) return;
          await api.startRelay();
          if (enroll === approved) enrollSetState('done', '授权已保存，已启动中继连接');
        } catch {
          if (enroll === approved) enrollSetState('error', '申请已批准，但未能启动。请检查主机上的连接设置。');
        }
        return;
      }
      if (status === 'denied') { enrollSetState('denied', '管理员拒绝了这次申请'); return; }
      if (status === 'expired') { enrollSetState('expired', '申请已过期，请重新提交'); return; }
      // 未知响应：继续轮询（deadline 兜底）
      enroll.timer = setTimeout(enrollPoll, ENROLL_POLL_MS);
      enroll.timer.unref?.();
    };
    tick();
  }

  const api = {
    dshPort,

    /** 启动本地代理（幂等）。端口被占自动 +1 重试；同时拉起稳定隧道注入口。 */
    async startProxy() {
      if (proxy) return proxy;
      let lastErr = null;
      for (let p = port; p < port + 10; p++) {
        try {
          proxy = await createProxyFn({
            port: p,
            host: getLanEnabled() ? '0.0.0.0' : '127.0.0.1',
            upstream: { host: dshHost, port: dshPort },
            auth: {
              sessionKey,
              getPin: (kind) => getPins()[kind] ?? '',
              isProtected: (kind) => (kind === 'public' ? true : getLanAuthEnabled()),
            },
            lanAccessEnabled: () => getLanEnabled(),
            launchToken,
            tunnelPort: getTunnelInletPort() || 3083,
          });
          if (p !== port) logInfo(`dsh-relay: port ${port} busy, proxy on ${p} | 端口被占，改用 ${p}`);
          // 注入口漂移持久化：外部的 frpc.toml 指向固定端口，漂移必须让用户无感
          if (proxy.tunnelPort && proxy.tunnelPort !== (getTunnelInletPort() || 3083)) {
            logInfo(`dsh-relay: tunnel inlet drifted to ${proxy.tunnelPort} | 隧道注入口被占，改用 ${proxy.tunnelPort}`);
            try { saveTunnelInletPort?.(proxy.tunnelPort); } catch { /* 忽略 */ }
          }
          return proxy;
        } catch (err) {
          if (err?.code !== 'EADDRINUSE') throw err;
          lastErr = err;
        }
      }
      throw lastErr ?? new Error('proxy start failed');
    },

    // Rebind just the LAN listener. The control socket and the two dedicated
    // loopback inlets are independent and must stay alive during a toggle.
    async rebindLan(enabled) {
      const p = await this.startProxy();
      if (rebinding) throw new Error('LAN listener is changing');
      const previous = p.server.address()?.address;
      const host = enabled ? '0.0.0.0' : '127.0.0.1';
      if (previous === host) return;
      const listen = target => new Promise((resolve, reject) => {
        const fail = err => { p.server.off('listening', ready); reject(err); };
        const ready = () => { p.server.off('error', fail); resolve(); };
        p.server.once('error', fail).once('listening', ready);
        p.server.listen(p.port, target);
      });
      rebinding = true;
      try {
        p.server.close();
        await listen(host);
      } catch (err) {
        if (!p.server.listening && previous) await listen(previous);
        throw err;
      } finally {
        rebinding = false;
      }
    },

    /** 开启中继（幂等）。中继与外接隧道互斥：开中继先停隧道。 */
    async startRelay() {
      const cfg = getRelayConfig();
      if (!cfg.url || !cfg.token) {
        throw new Error('请先在设置里填写服务端地址和密钥串 | set the relay server address and secret first');
      }
      const p = await this.startProxy();
      if (client?.running) { this._markMode('relay'); return publicUrlFromServer(cfg.url); }
      this.stopTunnel({ keepMarker: true });
      client = new RelayClientCls({
        serverUrl: cfg.url,
        token: cfg.token,
        caFile: cfg.caFile,
        proxyPort: p.inletPort ?? p.port,
        identity: collectIdentity(cfg.redactNetwork),
        onSessionRequest,
        native,
        onRotate: (token) => {
          // 服务端轮换密钥：持久化新密钥（start() 读 getRelayConfig 时即用新值）
          try { saveRelayConfig?.({ url: cfg.url, token }); } catch (err) { logWarn(`dsh-relay: persist rotated token failed: ${err?.message ?? err}`); }
        },
        onRevoked: () => {
          // 服务端 403：注册表里已没有这台设备的密钥（被删除/更换）。
          // 停止重试已经由 RelayClient 完成；这里只记录，状态 phase='token-revoked'
          // 会透传给设置页，UI 据此展示「重新申请接入」引导。
          logWarn('dsh-relay: relay token revoked by server — manual re-enroll required');
        },
        log: logInfo,
        onChange: (snap) => {
          relayState = snap;
          if (snap.phase === 'ready') onRelayReady();
        },
        ...(hooks.relayHooks ? { hooks: hooks.relayHooks } : {}),
      });
      client.start();
      persistAutoMarker();
      this._markMode('relay');
      return publicUrlFromServer(cfg.url);
    },

    stopRelay({ keepMarker = false } = {}) {
      client?.stop();
      client = null;
      relayState = { phase: 'idle', detail: '', attempts: 0, nextRetryAt: null, server: null };
      // 模式降级与标记清理只发生在「用户显式停止当前活跃通道」时；
      // dispose/模式切换（keepMarker=true）绝不动持久化状态，否则重启后无法自动恢复。
      const wasActiveMode = getAccessMode() === 'relay';
      if (!keepMarker) {
        if (wasActiveMode) { clearAutoMarker(); this._markMode('lan'); }
        else if (!tunnel?.running) clearAutoMarker();
      }
    },

    // ---------- 外接隧道（frp） ----------

    _markMode(mode) {
      try { setAccessMode?.(mode); } catch (err) { logWarn(`dsh-relay: persist access mode failed: ${err?.message ?? err}`); }
    },

    /** 开启外接隧道（幂等）。与中继互斥：开隧道先停中继。 */
    async startTunnel() {
      const p = await this.startProxy();
      if (!p.tunnelPort) throw new Error('隧道注入口未启动 | tunnel inlet not available');
      const cfg = getTunnelConfig();
      this.stopRelay({ keepMarker: true });
      if (!tunnel) {
        tunnel = createTunnelManager({
          home: homeDir,
          localPort: p.tunnelPort,
          log: { info: logInfo, warn: logWarn },
          onChange: (snap) => { tunnelState = snap; },
          ...(hooks.tunnelHooks ? { hooks: hooks.tunnelHooks } : {}),
        });
      }
      await tunnel.start(cfg);
      persistAutoMarker();
      this._markMode('tunnel');
      return tunnel.snapshot();
    },

    stopTunnel({ keepMarker = false } = {}) {
      tunnel?.stop();
      tunnelState = { phase: 'idle', tool: '', detail: '', publicUrl: '', attempts: 0, nextRetryAt: null, pid: null, logs: [] };
      const wasActiveMode = getAccessMode() === 'tunnel';
      if (!keepMarker) {
        if (wasActiveMode) { clearAutoMarker(); this._markMode('lan'); }
        else if (!client?.running) clearAutoMarker();
      }
    },

    tunnelDetect() {
      const cfg = getTunnelConfig();
      if (!tunnel) {
        // 未启动过 manager 也能探测：临时建一个（stop 状态，不 spawn）
        tunnel = createTunnelManager({
          home: homeDir,
          localPort: 0,
          log: { info: () => {}, warn: () => {} },
          onChange: (snap) => { tunnelState = snap; },
          ...(hooks.tunnelHooks ? { hooks: hooks.tunnelHooks } : {}),
        });
      }
      return tunnel.detect(cfg);
    },

    /**
     * 启动前真实验证：配置合法性 → frpc verify → 真实登录 frps → proxy 就绪/端口发现。
     * 隧道运行中不允许验证（探针会与正式通道抢同一 remotePort / proxy 名）。
     */
    async tunnelValidate() {
      if (tunnel?.running) throw new Error('隧道运行中，请先停止再验证 | stop the tunnel before validating');
      const p = await this.startProxy();
      const cfg = getTunnelConfig();
      const ad = getAdapter(cfg.tool);
      if (!ad) throw new Error(`未知隧道工具 | unknown tunnel tool: ${cfg.tool}`);
      if (typeof ad.validate !== 'function') throw new Error('该隧道工具不支持验证 | tool does not support live validation');
      const rb = ad.resolveBin({ ...cfg.config, ...(cfg.binPath ? { binPath: cfg.binPath } : {}) });
      if (!rb.bin) throw new Error(rb.reason);
      const adminPort = await freeLoopbackPort().catch(() => 0);
      const dir = join(homeDir, 'dsh-relay', 'tunnel-validate');
      const r = await ad.validate({
        bin: rb.bin,
        config: cfg.config,
        localPort: p.tunnelPort,
        dir,
        adminPort,
        ...(hooks.validateSpawn ? { spawnImpl: hooks.validateSpawn } : {}),
        ...(hooks.fetchImpl ? { fetchImpl: hooks.fetchImpl } : {}),
      });
      logInfo(`dsh-relay: tunnel validate ${r.ok ? 'ok' : 'FAILED'}${r.detail ? `: ${r.detail}` : ''}`);
      return { ok: !!r.ok, detail: r.detail ?? '', url: r.url ?? '', logs: Array.isArray(r.logs) ? r.logs.slice(-8) : [], binPath: rb.bin };
    },

    /**
     * 一键托管安装隧道二进制（frp：GitHub Releases 固定版本 → $DSH_HOME/dsh-relay/bin/）。
     * 幂等：机器上已有可用的 frpc 时直接返回 installed:false。
     * 装完后驻留校验：企业 EDR/杀软常对 frp 这类隧道二进制「首见即隔离」，
     * 文件若在数秒内消失要明确告诉用户加白名单，而不是让用户对着玄学报错猜。
     */
    async installTunnelTool() {
      const cfg = getTunnelConfig();
      const ad = getAdapter(cfg.tool);
      if (!ad) throw new Error(`未知隧道工具 | unknown tunnel tool: ${cfg.tool}`);
      const rb = ad.resolveBin({ ...cfg.config, ...(cfg.binPath ? { binPath: cfg.binPath } : {}) });
      if (rb.bin) return { installed: false, binPath: rb.bin };
      if (typeof ad.managedInstall !== 'function') throw new Error(rb.reason);
      logInfo('dsh-relay: tunnel tool missing, starting managed download…');
      const r = await ad.managedInstall({
        home: homeDir,
        log: logInfo,
        ...(hooks.installHooks ? { hooks: hooks.installHooks } : {}),
      });
      if (!r.already) {
        await new Promise((res) => setTimeout(res, 2500)); // 给实时扫描一点时间现形
        if (!existsSync(r.bin)) {
          logWarn(`dsh-relay: installed binary vanished: ${r.bin}`);
          throw new Error(`frpc 刚装好就被删了（${r.bin}）——几乎可以肯定是杀毒/企业安全软件隔离了它。请把上面这个目录加入白名单/信任区，然后重新点「一键下载」 | the freshly installed frpc was removed right after install — almost certainly your antivirus; whitelist the folder and retry`);
        }
      }
      return { installed: !r.already, binPath: r.bin };
    },

    /** 客户端主动申请接入服务端（准入审批流）。 */
    async enroll(serverUrl, code = '', options) {
      return enrollStart(serverUrl, code, options);
    },
    enrollCancel() { enrollClear(); },
    enrollState() {
      const cfg = getRelayConfig();
      return {
        phase: enroll?.phase ?? 'idle',
        detail: enroll?.detail ?? '',
        serverUrl: enroll?.serverUrl ?? httpBaseFromServer(cfg.url),
        configured: Boolean(cfg.token),
        fingerprint: enroll?.phase === 'pending' ? enroll.fingerprint : null,
        online: relayState.phase === 'ready' && Boolean(client?.running),
      };
    },

    /**
     * 在线机器清单（服务端 peers 帧的快照）。
     * 结构 { self, peers:[{id,name,hostname,os,online}] } —— 只含公开身份。
     * 老服务端不发 peers 帧 / 还没连上 → { self: null, peers: [] }（空兜底，不报错）。
     */
    openNative(peer) { return client.openNative(peer); },
    sessionPeers() { return client?.sessionPeers?.() ?? null; },

    async pairDevice(request) {
      if (!client?.running || !client.pairDevice) throw Object.assign(new Error('OFFLINE'), {code:'OFFLINE'});
      return client.pairDevice(request);
    },

    async requestSession(packet) {
      if (!client?.running || !client.requestSession) throw Object.assign(new Error('OFFLINE'), { code:'OFFLINE' });
      return client.requestSession(packet);
    },

    peers() {
      const p = client?.peers ?? client?.server?.peers ?? null;
      return {
        self: typeof p?.self === 'string' ? p.self : null,
        peers: Array.isArray(p?.peers) ? p.peers : [],
      };
    },

    /** 重启后自动恢复：按持久化的接入方式（mode）重新拉起；无标记则不动。 */
    async restoreIfNeeded() {
      try {
        readFileSync(autoMarkerPath, 'utf8');
      } catch { return false; }
      const mode = getAccessMode();
      try {
        if (mode === 'tunnel') {
          await this.startTunnel();
          logInfo('dsh-relay: tunnel auto-restored | 已自动恢复外接隧道');
          return true;
        }
        if (mode === 'relay') {
          const cfg = getRelayConfig();
          if (!cfg.url || !cfg.token) return false;
          await this.startRelay();
          logInfo('dsh-relay: relay auto-restored | 已自动恢复中继');
          return true;
        }
        return false; // lan：无外网接入需恢复
      } catch (err) {
        logWarn(`dsh-relay: auto-restore failed | 自动恢复失败: ${err?.message ?? err}`);
        return false;
      }
    },

    async status() {
      const p = await this.startProxy();
      const lan = lanIp();
      const lanUrl = lan ? `http://${lan}:${p.port}` : null;
      const cfg = getRelayConfig();
      const rsrv = client?.server ?? null; // hello 快照 { name, protocol, pool, client, portal }
      const publicUrl = client?.running ? publicUrlFromServer(cfg.url) : '';
      // 服务端支持入口页（portal）时，链接/二维码带上本机 pick：扫哪台的码就进哪台
      const relayUrl = client?.running ? relayAccessUrl(publicUrl, rsrv) : '';
      const tSnap = tunnel?.snapshot() ?? tunnelState;
      const tunnelUrl = tSnap.publicUrl || '';
      const tcfg = getTunnelConfig();
      const peers = this.peers();
      return {
        proxyRunning: true,
        proxyPort: p.port,
        tunnelInletPort: p.tunnelPort ?? null,
        dshPort,
        mode: getAccessMode(),
        lanUrl,
        lanQr: await qrCached(lanUrl),
        lanCandidates: allLanCandidates(),
        lanIpOverride: String(getLanIpOverride() ?? ''),
        lanAuthEnabled: getLanAuthEnabled(),
        lanEnabled: getLanEnabled(),
        relayRunning: Boolean(client?.running),
        relayUrl: relayUrl || null,
        relayQr: relayUrl ? await qrCached(relayUrl) : null,
        relayState,
        relayConfig: { url: cfg.url, tokenSet: Boolean(cfg.token), customCa: Boolean(cfg.caFile) },
        tunnelRunning: Boolean(tunnel?.running),
        tunnelUrl: tunnelUrl || null,
        tunnelQr: tunnelUrl ? await qrCached(tunnelUrl) : null,
        tunnelState: tSnap,
        tunnelConfig: { tool: tcfg.tool, binPath: tcfg.binPath, config: tcfg.config },
        enroll: this.enrollState(),
        // 在线机器清单（老服务端 → 空数组兜底；设置页选择器据此渲染）
        sessionDevices: this.sessionPeers()?.peers.map(peer => peer.id) ?? null,
        peers: peers.peers,
        self: peers.self,
      };
    },

    async dispose() {
      this.stopRelay({ keepMarker: true });
      this.stopTunnel({ keepMarker: true });
      enrollClear();
      if (proxy) {
        const p = proxy;
        proxy = null;
        try { await p.close(); } catch { /* 忽略 */ }
      }
    },
  };
  return api;
}
