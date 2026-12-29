// dsh-relay 设置页 RPC 契约（client 与 host 共享）
export const RELAY_RPC_CHANNEL = '/dsh-relay';

export const RELAY_ENDPOINTS = Object.freeze({
  status: 'relay.status',
  peers: 'relay.peers',
  session: 'relay.session',
  relayStart: 'relay.start',
  relayStop: 'relay.stop',
  relaySetConfig: 'relay.setConfig',
  lanSetEnabled: 'lan.setEnabled',
  lanAuthSetEnabled: 'lanAuth.setEnabled',
  lanSetOverride: 'lan.setOverride',
  pinSetCustom: 'pin.setCustom',
  relayReset: 'relay.reset',
  relayEnroll: 'relay.enroll',
  relayEnrollState: 'relay.enrollState',
  relayEnrollCancel: 'relay.enroll.cancel',
  tunnelStatus: 'tunnel.status',
  tunnelDetect: 'tunnel.detect',
  tunnelValidate: 'tunnel.validate',
  tunnelInstall: 'tunnel.installTool',
  tunnelSetConfig: 'tunnel.setConfig',
  tunnelStart: 'tunnel.start',
  tunnelStop: 'tunnel.stop',
});

const MODES = ['relay', 'tunnel', 'lan'];
const TUNNEL_TOOLS = ['frp'];
const TUNNEL_PHASES = ['idle', 'starting', 'running', 'backoff', 'error'];

/** status 的浏览器可见字段兜底。 */
export function redactStatus(s) {
  const ts = s?.tunnelState && typeof s.tunnelState === 'object' ? s.tunnelState : {};
  const tcfg = s?.tunnelConfig && typeof s.tunnelConfig === 'object' ? s.tunnelConfig : {};
  // 在线机器清单：老 host / 老服务端没有该字段 → 空兜底，选择器只显示「此计算机」不报错
  const rawPeers = Array.isArray(s?.peers) ? s.peers : [];
  return {
    proxyRunning: s?.proxyRunning === true,
    proxyPort: s?.proxyPort ?? null,
    dshPort: s?.dshPort ?? null,
    // 接入方式；老 host 无 mode 字段时按运行中的通道推断
    mode: MODES.includes(s?.mode) ? s.mode : (s?.relayRunning === true ? 'relay' : 'lan'),
    lanUrl: s?.lanUrl ?? null,
    lanQr: s?.lanQr ?? null,
    lanCandidates: Array.isArray(s?.lanCandidates) ? s.lanCandidates : [],
    lanIpOverride: s?.lanIpOverride ?? '',
    lanEnabled: s?.lanEnabled !== false,
    lanAuthEnabled: s?.lanAuthEnabled !== false,
    relayRunning: s?.relayRunning === true,
    relayUrl: s?.relayUrl ?? null,
    relayQr: s?.relayQr ?? null,
    relayState: s?.relayState ?? { phase: 'idle' },
    relayConfig: {
      url: typeof s?.relayConfig?.url === 'string' ? s.relayConfig.url : '',
      tokenSet: s?.relayConfig?.tokenSet === true,
      customCa: s?.relayConfig?.customCa === true,
    },
    // ---- 外接隧道 ----
    tunnelInletPort: Number(s?.tunnelInletPort) > 0 ? Number(s.tunnelInletPort) : null,
    tunnelRunning: s?.tunnelRunning === true,
    tunnelUrl: s?.tunnelUrl ?? null,
    tunnelQr: s?.tunnelQr ?? null,
    tunnelState: {
      phase: TUNNEL_PHASES.includes(ts.phase) ? ts.phase : 'idle',
      tool: typeof ts.tool === 'string' ? ts.tool : '',
      detail: typeof ts.detail === 'string' ? ts.detail : '',
      publicUrl: typeof ts.publicUrl === 'string' ? ts.publicUrl : '',
      attempts: Number.isFinite(ts.attempts) ? ts.attempts : 0,
      nextRetryAt: Number.isFinite(ts.nextRetryAt) ? ts.nextRetryAt : null,
      pid: ts.pid ?? null,
      logs: Array.isArray(ts.logs) ? ts.logs : [],
    },
    tunnelConfig: {
      tool: TUNNEL_TOOLS.includes(tcfg.tool) ? tcfg.tool : 'frp',
      binPath: typeof tcfg.binPath === 'string' ? tcfg.binPath : '',
      config: tcfg.config && typeof tcfg.config === 'object' ? tcfg.config : {},
    },
    accessToken: s?.accessToken ?? null,
    lanToken: s?.lanToken ?? null,
    publicPinCustom: s?.publicPinCustom === true,
    lanPinCustom: s?.lanPinCustom === true,
    enroll: s?.enroll ?? { phase: 'idle', detail: '' },
    sessionDevices: Array.isArray(s?.sessionDevices)
      ? s.sessionDevices.filter(id => typeof id === 'string') : null,
    peers: rawPeers.map((p) => ({
      id: typeof p?.id === 'string' ? p.id : '',
      name: typeof p?.name === 'string' ? p.name : '',
      hostname: typeof p?.hostname === 'string' ? p.hostname : '',
      os: typeof p?.os === 'string' ? p.os : '',
      online: p?.online === true,
    })),
    self: typeof s?.self === 'string' ? s.self : null,
  };
}

/**
 * 一台机器的展示名：管理员显示名 > 客户端上报的 hostname > 客户端 id。
 * 三者都空 → 空串（调用方决定兜底文案）。
 * @param {object|null|undefined} peer peers 帧里的一台机器
 * @returns {string} 展示名
 */
export function relayPeerDisplayName(peer) {
  if (!peer || typeof peer !== 'object') return '';
  const name = typeof peer.name === 'string' ? peer.name.trim() : '';
  if (name) return name;
  const hostname = typeof peer.hostname === 'string' ? peer.hostname.trim() : '';
  if (hostname) return hostname;
  const id = typeof peer.id === 'string' ? peer.id.trim() : '';
  return id;
}

/**
 * 把 status 里的 peers/self 摊平成「工作位置」选择器要的条目表。
 *
 * self 是当前 Host 在中继服务端注册的客户端 id，不能单凭它判断页面的访问方式。
 * 老 host / 老服务端没有 peers 帧 → self 为空 → hasRelay=false。
 * @param {object|null|undefined} status redactStatus 后的状态
 * @returns {{self: string|null, current: {id: string|null, name: string, known: boolean}, remotes: Array<{id: string, name: string, os: string, online: boolean, selectable: boolean}>, hasRelay: boolean}}
 */
export function relayLocationEntries(status) {
  const self = typeof status?.self === 'string' && status.self ? status.self : null;
  const peers = Array.isArray(status?.peers) ? status.peers : [];
  const currentPeer = self ? peers.find((p) => p?.id === self) ?? null : null;
  const current = {
    id: self,
    name: relayPeerDisplayName(currentPeer) || (self ?? ''),
    known: currentPeer !== null,
  };
  const remotes = peers
    .filter((p) => p && p.id !== self)
    .map((p) => {
      const online = p.online === true;
      return {
        id: typeof p.id === 'string' ? p.id : '',
        name: relayPeerDisplayName(p),
        os: typeof p.os === 'string' ? p.os : '',
        online,
        // 离线机器置灰不可选（离线时改道过去只会拿到一个连不上的页面）
        selectable: online,
      };
    });
  return { self, current, remotes, hasRelay: self !== null };
}
