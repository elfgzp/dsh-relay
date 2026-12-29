// dsh-relay 设置页 v3：围绕「接入方式」自有的信息架构设计
//   顶部状态横幅（按接入方式感知）→ 接入方式（模式卡片：自建服务端 / 外接隧道 + 仅局域网行）→ 局域网 → 高级
// 与平台设计令牌对齐，但布局与交互为本项目原创。
import { createElement as h, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RELAY_RPC_CHANNEL, RELAY_ENDPOINTS, redactStatus, relayLocationEntries, relayPeerDisplayName } from './api.js';

import { DeviceSettings } from './device-settings.jsx';
import { createNotices, NoticeArea } from './notices.jsx';
import { WorkspaceList } from './workspace-list.jsx';
import { createMachineIndex } from './machine-index.js';
import {installNativeChild} from './native-child.js';
import { createSessionDesk, SessionDesk } from './session-desk.jsx';

const name = 'dsh-relay';
const inject = ['connection', 'slots', 'locale', 'layout', 'uiWorkspace'];

const zh = {
  localeTag: 'zh',
  appTitle: 'DSH Relay',
  appSub: '从任何网络访问这台电脑上的 DSH：自建服务端，或 frp 隧道',
  stReady: '已连接服务端 · 外网可访问',
  stConnecting: '正在连接服务端…',
  stReconnecting: '连接中断，自动重连中',
  stIdle: '未开启',
  stError: '连接错误',
  stRevoked: '密钥已失效（服务端已删除/更换本机密钥），已停止自动重连',
  openRelay: '开启外网访问',
  stopRelay: '停止',
  opening: '连接中…',
  secAccess: '接入方式',
  desk: '多端会话',
  deskHint: '选择支持多端会话的设备可在此窗口并排续聊。旧版设备仅支持整机访问。',
  wholeDevice: '整机访问',
  secLan: '局域网直连',
  modeRelay: '自建服务端',
  modeRelayDesc: '自己的中继服务端：多台电脑统一管理、准入审批、密钥轮换',
  modeTunnel: 'frp 隧道',
  modeTunnelDesc: '复用已有的 frp 服务，无需部署服务端',
  modeActive: '使用中',
  lanSummaryOff: '外网访问未开启',
  lanSummaryRelay: '外网经中继服务端开放',
  lanSummaryTunnel: '外网经外接隧道开放',
  stopAllWan: '停止外网访问',
  tunnelTool: '隧道工具',
  tunnelSave: '保存配置',
  tunnelStart: '启动隧道',
  tunnelDownload: '下载',
  toolMissing: '未找到',
  tunnelRunningHint: '隧道运行中，修改配置请先停止',
  tunnelStateRunning: '隧道运行中',
  tunnelStateStarting: '正在启动隧道…',
  tunnelStateBackoff: '隧道进程异常退出，自动重启中',
  tunnelStateError: '隧道错误',
  tunnelStateIdle: '隧道未启动',
  fServerAddr: 'frps 服务器地址',
  fServerAddrPh: 'frps.example.com:7000（端口可省略，默认 7000）',
  fToken: '鉴权 token',
  fRemotePort: '远程端口（可选）',
  fRemotePortPh: '留空 = 由 frps 随机分配，自动发现',
  fBinPath: 'frpc 路径（可空 = 自动探测）',
  vBtn: '验证连接',
  vRunning: '正在验证：连接 frps 并测试登录…',
  vOkUrl: '验证通过，公网地址可用',
  vOkNoUrl: '验证通过：token 有效，已成功登录 frps',
  vFail: '验证失败：',
  vHint: '启动前会先自动验证；验证会真实连接一次 frps 并测试登录',
  installBtn: '一键下载 frpc',
  installRunning: '正在下载 frpc（约 15MB，跟随系统代理）…',
  installOk: '✓ frpc 已装好',
  installFail: '下载失败：',
  installHint: '这台机器还没装 frpc。点下面一键下载（自动跟随系统代理），或手动下载后放进「高级」里的路径',
  warnPlainTcp: '手机到 frps 之间为明文 HTTP，访问密码会经过该链路；frps 有域名和证书时建议在 frps 前加一层 HTTPS 反代',
  advTunnel: '高级',
  advTunnelDesc: '本机回环端口。任何隧道工具把流量转发到这里即可接入，无需插件托管',
  cfgTitle: '连接到你的服务端',
  cfgStep1: '① 服务端地址',
  cfgStep2: '② 服务端密钥串（在服务端管理台生成/批准接入后自动获得）',
  serverPlaceholder: 'relay.example.com 或 192.0.2.4:8443',
  tokenPlaceholder: 'RELAY_TOKEN 的值',
  cfgSave: '保存并连接',
  cfgSaveOnly: '保存',
  cfgEdit: '修改服务端',
  cfgCurrent: '当前服务端',
  qrHintWan: '手机浏览器打开此地址（任意网络）',
  qrHintPortal: '多台电脑共用此入口：扫哪台的码进哪台；换机器时打开「地址 + /_/」重新选择。',
  qrHintLan: '手机连同一 WiFi 扫码直达',
  wanOffHint: '开启后，手机在任意网络都能通过你的中继服务端访问这里。',
  pinTitle: '访问密码',
  pinDesc: '8 位字母/数字；自定义后不再轮换',
  lanPinDesc: '局域网入口的独立密码',
  customize: '自定义',
  reveal: '显示',
  hide: '隐藏',
  lanSwitch: '局域网入口',
  lanAuthSwitch: '局域网密码',
  lanOff: '局域网入口已关闭',
  serverStats: '服务端实时：{phone} 台设备在线 · 隧道池空闲 {idle}',
  retryInfo: '第 {n} 次重试 · 约 {s} 秒后自动重试',
  adv: '高级',
  advAddress: '局域网地址',
  enrollTitle: '一键接入（推荐）',
  enrollCodeLabel: '邀请码（服务端开启时必填）',
  enrollCodePh: '没有可留空',
  enrollBtn: '申请接入',
  enrollPending: '申请已提交，等待管理员批准',
  enrollFingerprint: '申请指纹（请与管理员核对完整 SHA-256）',
  caOnHost: '此地址和专用 CA 由本机配置管理。',
  enrollHint: '管理员在服务端管理台批准后自动完成配置，无需复制密钥串',
  revokedHint: '在下方重新提交接入申请，管理员批准后即恢复，无需手动填密钥。',
  enrollBack: '← 返回一键接入',
  manualToken: '手动填写 Token（高级）',
  cancelEnroll: '取消申请',
  auto: '自动选择',
  reset: '恢复出厂',
  resetDesc: '清空本插件全部设置并重置密码（不影响 DSH 其它数据）',
  resetTitle: '恢复出厂设置？',
  resetBody: '服务端地址、Token、开关与自定义密码都会被清空，密码重置后手机需要重新输入。',
  confirm: '确认',
  cancel: '取消',
  copy: '复制',
  errPrefix: '出错了：',
  // ---- P2：工作位置（切换整机） ----
  locationTitle: '工作位置',
  currentMachine: '当前：{name}',
  openInBrowser: '将在浏览器中打开目标机器，当前窗口和草稿会保留。',
  noRelayAddress: '中继地址不可用，请检查 DSH Relay 设置。',
  openFailed: '无法打开浏览器，请检查系统默认浏览器设置。',
  switchHint: '切换会重新载入页面并断开当前连接，未发送的草稿会丢失',
  thisComputer: '此计算机',
  remoteHint: '远程',
  currentVia: '当前：{name}（你正在通过中继访问它）',
  originBadge: '你正在访问 {name}（经 dsh-relay 中继）',
  localDirect: '本机直连（未通过中继）',
  offlineBadge: '离线',
};

const en = {
  localeTag: 'en',
  appTitle: 'DSH Relay',
  appSub: 'Reach the DSH on this computer from anywhere — your own relay server, or a frp tunnel',
  stReady: 'Connected · internet access active',
  stConnecting: 'Connecting to relay server…',
  stReconnecting: 'Connection lost, reconnecting',
  stIdle: 'Off',
  stError: 'Connection error',
  stRevoked: 'Token revoked by server — auto-retry stopped, please re-enroll',
  openRelay: 'Enable internet access',
  stopRelay: 'Stop',
  opening: 'Connecting…',
  secAccess: 'Access mode',
  desk: 'Device sessions',
  deskHint: 'Open conversations side by side in this window. Older devices only support full-page access.',
  wholeDevice: 'Full page',
  secLan: 'LAN direct',
  modeRelay: 'Relay server',
  modeRelayDesc: 'Your own relay: multi-device management, approval join, key rotation',
  modeTunnel: 'frp tunnel',
  modeTunnelDesc: 'Reuse a frp server you already have — no server to deploy',
  modeActive: 'Active',
  lanSummaryOff: 'Internet access is off',
  lanSummaryRelay: 'Internet access via relay server',
  lanSummaryTunnel: 'Internet access via external tunnel',
  stopAllWan: 'Stop internet access',
  tunnelTool: 'Tunnel tool',
  tunnelSave: 'Save settings',
  tunnelStart: 'Start tunnel',
  tunnelDownload: 'Download',
  toolMissing: 'not found',
  tunnelRunningHint: 'Tunnel is running — stop it before changing settings',
  tunnelStateRunning: 'Tunnel running',
  tunnelStateStarting: 'Starting tunnel…',
  tunnelStateBackoff: 'Tunnel exited, restarting',
  tunnelStateError: 'Tunnel error',
  tunnelStateIdle: 'Tunnel not running',
  fServerAddr: 'frps server address',
  fServerAddrPh: 'frps.example.com:7000 (port optional, defaults to 7000)',
  fToken: 'Auth token',
  fRemotePort: 'Remote port (optional)',
  fRemotePortPh: 'empty = assigned by the frps, auto-discovered',
  fBinPath: 'frpc path (empty = auto-detect)',
  vBtn: 'Test connection',
  vRunning: 'Testing: connecting to frps and logging in…',
  vOkUrl: 'OK — public URL is reachable',
  vOkNoUrl: 'OK — token valid, logged in to frps',
  vFail: 'Validation failed: ',
  vHint: 'Starting validates automatically first; the test really connects to the frps and logs in once',
  installBtn: 'Download frpc',
  installRunning: 'Downloading frpc (~15 MB, follows system proxy)…',
  installOk: '✓ frpc installed',
  installFail: 'Download failed: ',
  installHint: 'frpc is not installed on this machine. Download it in one click (follows the system proxy), or install it manually and set the path under Advanced.',
  warnPlainTcp: 'Traffic between your phone and the frp server is plain HTTP — the access PIN travels over it. Prefer an HTTPS front end in front of frps when it has a domain and certificate.',
  advTunnel: 'Advanced',
  advTunnelDesc: 'Loopback port on this computer. Any tunnel tool can simply forward traffic here — no supervision needed',
  cfgTitle: 'Connect to your relay server',
  cfgStep1: '① Server address',
  cfgStep2: '② Server secret (from admin console or auto-issued on approval)',
  serverPlaceholder: 'relay.example.com or 192.0.2.4:8443',
  tokenPlaceholder: 'value of RELAY_TOKEN',
  cfgSave: 'Save & connect',
  cfgSaveOnly: 'Save',
  cfgEdit: 'Edit server',
  cfgCurrent: 'Server',
  qrHintWan: 'Open on your phone (any network)',
  qrHintPortal: 'Multiple machines share this entry: each QR opens its own machine. To switch later, open "<address>/_/" .',
  qrHintLan: 'Same Wi-Fi: scan to open',
  wanOffHint: 'Once enabled, your phone can reach this DSH through your relay server from anywhere.',
  pinTitle: 'Access PIN',
  pinDesc: '8 letters/digits; fixed once customized',
  lanPinDesc: 'Separate PIN for the LAN entry',
  customize: 'Customize',
  reveal: 'Show',
  hide: 'Hide',
  lanSwitch: 'LAN entry',
  lanAuthSwitch: 'LAN PIN',
  lanOff: 'LAN entry is disabled',
  serverStats: 'Server live: {phone} device(s) online · pool idle {idle}',
  retryInfo: 'retry #{n} in ~{s}s',
  adv: 'Advanced',
  advAddress: 'LAN address',
  enrollTitle: 'One-click join (recommended)',
  enrollCodeLabel: 'Invite code (if required by the server)',
  enrollCodePh: 'leave empty if none',
  enrollBtn: 'Request access',
  enrollPending: 'Waiting for administrator approval',
  enrollFingerprint: 'Request fingerprint (compare all 64 characters with the administrator)',
  caOnHost: 'This address and dedicated CA are managed on this host.',
  enrollHint: 'Approve it in the server admin console — no secret copy-paste needed',
  revokedHint: 'Submit a new access request below; once approved by the admin, access is restored — no manual token needed.',
  enrollBack: '← Back to one-click join',
  manualToken: 'Enter token manually (advanced)',
  cancelEnroll: 'Cancel request',
  auto: 'Auto',
  reset: 'Factory reset',
  resetDesc: 'Clears all plugin settings and resets PINs (DSH data untouched)',
  resetTitle: 'Factory reset?',
  resetBody: 'Server address, token, switches and custom PINs will be cleared; phones must sign in again.',
  confirm: 'Confirm',
  cancel: 'Cancel',
  copy: 'Copy',
  errPrefix: 'Error: ',
  // ---- P2: working location (whole-browser switch) ----
  locationTitle: 'Working location',
  currentMachine: 'Current: {name}',
  openInBrowser: 'Open the selected machine in a browser and keep this window and its draft.',
  noRelayAddress: 'Relay address unavailable. Check DSH Relay settings.',
  openFailed: 'Could not open a browser. Check your default browser settings.',
  switchHint: 'Switching reloads the page and disconnects the current connection; unsent drafts are lost.',
  thisComputer: 'This computer',
  remoteHint: 'Remote',
  currentVia: 'Current: {name} (you are accessing it through the relay)',
  originBadge: 'You are accessing {name} (via the dsh-relay relay)',
  localDirect: 'Direct connection (not through the relay)',
  offlineBadge: 'Offline',
};

// ---------- 样式（原创布局：状态横幅 + 接入方式卡片 + 引导式配置 + 折叠次级区） ----------
const desktopStyles = {
  wrap: { background: 'var(--dsw-alias-bg-layer-1,#fff)', border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 14, overflow: 'hidden' },
  banner: (color) => ({ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', background: color, color: '#fff' }),
  dot: () => ({ width: 10, height: 10, borderRadius: '50%', background: '#fff', boxShadow: '0 0 0 3px rgba(255,255,255,.25)', flexShrink: 0 }),
  body: { padding: '14px 18px 18px' },
  sectionLabel: { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: 'var(--dsw-alias-label-tertiary,#8b93a1)', textTransform: 'uppercase', margin: '18px 0 8px' },
  card: { border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', borderRadius: 10, padding: '12px 14px' },
  field: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)' },
  input: { font: 'inherit', display: 'block', width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 13, border: '1px solid var(--dsw-alias-border-l2,#d1d5db)', borderRadius: 8, outline: 'none', marginTop: 4, background: 'var(--dsw-alias-bg-layer-1,#fff)', color: 'inherit' },
  primary: { font: 'inherit', cursor: 'pointer', border: 'none', background: 'var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))', color: '#fff', height: 34, padding: '0 18px', borderRadius: 8, fontSize: 13, fontWeight: 600 },
  mini: { font: 'inherit', cursor: 'pointer', border: '1px solid var(--dsw-alias-border-l2,#d1d5db)', background: 'transparent', color: 'inherit', height: 24, padding: '0 8px', borderRadius: 6, fontSize: 11 },
  danger: { color: 'var(--dsw-alias-state-error-primary,#dc2626)' },
  url: { font: '600 15px ui-monospace,Menlo,monospace', wordBreak: 'break-all', color: 'var(--dsw-alias-label-primary,inherit)' },
  pin: { font: '16px ui-monospace,Menlo,monospace', letterSpacing: 3 },
  muted: { color: 'var(--dsw-alias-label-tertiary,#8b93a1)', fontSize: 12, lineHeight: 1.5 },
  qr: { width: 132, height: 132, borderRadius: 8, display: 'block' },
  grid2: { display: 'grid', gridTemplateColumns: '132px 1fr', gap: 14, alignItems: 'start' },
  warn: { color: 'var(--dsw-alias-state-warn-primary,#b45309)', fontSize: 12 },
  err: { color: 'var(--dsw-alias-state-error-primary,#dc2626)', fontSize: 12 },
  ok: { color: 'var(--dsw-alias-state-success-primary,#16a34a)', fontSize: 12 },
  link: { color: 'var(--dsw-alias-brand-primary,#4f6ef7)', textDecoration: 'underline' },
};
const tapTarget = { minWidth: 44, minHeight: 44, maxWidth: '100%', height: 'auto', whiteSpace: 'normal', padding: '7px 12px' };
const phoneStyles = {
  ...desktopStyles,
  wrap: { ...desktopStyles.wrap, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' },
  body: { padding: '12px 10px' },
  banner: color => ({ ...desktopStyles.banner(color), padding: '12px 10px', flexWrap: 'wrap' }),
  grid2: { ...desktopStyles.grid2, gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 },
  qr: { ...desktopStyles.qr, maxWidth: '100%', objectFit: 'contain', justifySelf: 'center' },
  primary: { ...desktopStyles.primary, ...tapTarget, fontSize: 14 },
  mini: { ...desktopStyles.mini, ...tapTarget, fontSize: 13 },
  input: { ...desktopStyles.input, minWidth: 0, maxWidth: '100%', minHeight: 44, fontSize: 16 },
  link: { ...desktopStyles.link, minHeight: 44, display: 'inline-flex', alignItems: 'center' },
};
const STATE_COLORS = { ready: '#16a34a', connecting: '#d97706', reconnecting: '#d97706', error: '#dc2626', 'token-revoked': '#dc2626', idle: '#6b7280' };
const TUNNEL_STATE_COLORS = { running: '#16a34a', starting: '#d97706', backoff: '#d97706', error: '#dc2626', idle: '#6b7280' };

// ==================== P2：工作位置（切换整机） ====================
//
// 选择另一台机器只打开对应的中继页面，不迁移会话。
// 仅在中继页面内整页切换，桌面和直连 Web 保持当前连接。

/** 显示器图标（内联 SVG，零新 externals）。 */
function MonitorIcon({ size = 14 }) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  },
    h('rect', { x: 2.5, y: 4, width: 19, height: 12.5, rx: 2 }),
    h('path', { d: 'M8 20.5h8' }),
    h('path', { d: 'M12 16.5v4' }));
}

// ---------- 模块级小 store：协调 chip / 菜单面板 / 页面级指示 ----------
//
// 三个注册项分属不同 slot 树（hero.options / shell.overlay / header.leading），
// 没有共同的 React 上下文；用一个模块级 store + useSyncExternalStore 让它们共享
// 同一份状态（当前机器、机器清单、菜单开关）。
const locationStore = {
  entries: null,
  menuOpen: false,
  anchor: null,
  signature: '',
  desk: null,
  version: 0,
  listeners: new Set(),
  snapshot: { entries: null, menuOpen: false, anchor: null, version: 0 },
};

/** 重新计算 store 快照并通知订阅者（版本号保证 getSnapshot 引用稳定变化）。 */
function publishLocation() {
  locationStore.version += 1;
  locationStore.snapshot = {
    entries: locationStore.entries,
    menuOpen: locationStore.menuOpen,
    anchor: locationStore.anchor,
    desk: locationStore.desk,
    version: locationStore.version,
  };
  for (const fn of [...locationStore.listeners]) {
    try { fn(); } catch { /* 忽略 */ }
  }
}

// self only identifies the connected host. The desktop and direct Web pages
// can see the same peer list, but only the relay origin serves /_/?pick=.
function locationEntries(status) {
  if (!status) return null;
  const entries = relayLocationEntries(status);
  let origin = null;
  try {
    const url = new URL(status.relayUrl);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      origin = url.origin;
    }
  } catch { /* No usable relay address yet. */ }
  const viaRelay = !!origin && typeof window !== 'undefined' && window.location?.origin === origin;
  const capable = Array.isArray(status.sessionDevices) ? new Set(status.sessionDevices) : null;
  for (const peer of entries.remotes) {
    peer.session = peer.online && !!capable?.has(peer.id);
    peer.selectable = peer.selectable && !!peer.id && (!!origin || peer.session);
  }
  return { ...entries, origin, viaRelay, desk: !!capable };
}

/**
 * 写入最新状态（来自 relay.status 轮询）。
 *
 * 只有「机器清单真的变了」才发布快照 —— 3s 轮询每轮都产出新的 status 对象，
 * 不做内容比对的话 chip / 面板 / 指示每 3 秒重渲染一次。
 * @param {object|null} status redactStatus 后的状态
 */
function setLocationStatus(status) {
  const entries = locationEntries(status);
  const signature = entries
    ? JSON.stringify([entries.origin, entries.self, entries.current.name, entries.desk, entries.remotes.map((r) => [r.id, r.name, r.os, r.online, r.session])])
    : '';
  if (signature === locationStore.signature) return;
  locationStore.entries = entries;
  locationStore.signature = signature;
  publishLocation();
}

/** 打开 / 关闭菜单面板（带锚点位置，菜单贴 chip 显示）。 */
function setLocationMenu(open, anchor) {
  if (locationStore.menuOpen === open) return;
  locationStore.menuOpen = open;
  locationStore.anchor = anchor ?? null;
  publishLocation();
}

const DEVICE_PANEL = 'dsh-relay.sessions';
function openDesk(target = '', preferences = false, entry = null, resume = null) {
  locationStore.desk = {target, preferences, entry, resume};
  locationStore.menuOpen = false;
  locationStore.anchor = null;
  publishLocation();
  locationStore.navigate?.(DEVICE_PANEL);
}

/** 订阅 store（useSyncExternalStore 的 subscribe 侧）。 */
function subscribeLocation(fn) {
  locationStore.listeners.add(fn);
  return () => { locationStore.listeners.delete(fn); };
}

/** 读取 store 快照（useSyncExternalStore 的 getSnapshot 侧）。 */
function getLocationSnapshot() {
  return locationStore.snapshot;
}

/** 订阅并读取当前的工作位置条目表。 */
function useLocationEntries() {
  return useSyncExternalStore(subscribeLocation, getLocationSnapshot).entries;
}

/** 订阅并读取菜单开关态。 */
function useLocationMenuOpen() {
  return useSyncExternalStore(subscribeLocation, getLocationSnapshot).menuOpen;
}

/**
 * composer 里有没有未发送的草稿。
 *
 * composer 是 Lexical 的 contenteditable，带 `data-composer-input` 属性；草稿是
 * 它的文本内容。判空只读 DOM，不碰宿主状态。
 * @returns {boolean} 是否有未发送文本
 */
function composerHasDraft() {
  if (typeof document === 'undefined') return false;
  const el = document.querySelector('[data-composer-input]');
  if (!el) return false;
  const text = (el.textContent ?? '').replace(/[\u200B\uFEFF]/g, '').trim();
  return text.length > 0;
}

/**
 * 通过中继入口选择目标机器，交由服务端处理门户认证和路由。
 * @param {string} id 目标机器的客户端 id
 * @param {(key: string, params?: object) => string} t 文案函数
 */
function switchMachine(id, t) {
  const entries = locationStore.entries;
  if (!id || !entries?.origin || typeof window === 'undefined') return;
  const url = `${entries.origin}/_/?pick=${encodeURIComponent(id)}`;
  if (!entries.viaRelay) {
    // Electron hands the URL to the system browser and returns null even on success.
    try { window.open(url, '_blank', 'noopener,noreferrer'); }
    catch { window.alert?.(t('openFailed')); }
    return;
  }
  if ((entries.desk || locationStore.desk || composerHasDraft()) && !window.confirm?.(t('switchHint'))) return;
  window.location.assign(url);
}

// Keep the layout local to our slots. Do not alter the host viewport, hero row or other plugins.
function compactLayout() {
  return typeof window !== 'undefined' && (window.innerWidth <= 680 ||
    (window.innerHeight <= 540 && window.matchMedia?.('(pointer: coarse)').matches === true));
}
function watchSize(fn) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
}
const useCompact = () => useSyncExternalStore(watchSize, compactLayout, () => false);
const ellipsis = { minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

/** chip / 指示条 / 菜单面板共用的样式。 */
const LOC = {
  chip: {
    display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px',
    borderRadius: 8, fontSize: 12, fontFamily: 'inherit', cursor: 'pointer',
    border: '1px solid var(--dsw-alias-border-l2,#d1d5db)',
    background: 'var(--dsw-alias-bg-layer-1,#fff)', color: 'inherit',
  },
  badge: {
    display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 8px',
    borderRadius: 6, fontSize: 11, whiteSpace: 'nowrap',
    border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)',
    background: 'var(--dsw-alias-bg-layer-1,#fff)',
    color: 'var(--dsw-alias-label-secondary,#6b7280)',
 },
  panel: {
    position: 'fixed', zIndex: 10050, minWidth: 280, maxWidth: 360,
    background: 'var(--dsw-alias-bg-layer-1,#fff)',
    border: '1px solid var(--dsw-alias-border-l2,#e5e7eb)',
    borderRadius: 12, padding: 10,
    boxShadow: '0 12px 32px rgba(0,0,0,.18)', fontSize: 13,
  },
  row: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
    padding: '7px 8px', borderRadius: 8, fontSize: 13, fontFamily: 'inherit',
    background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer',
  },
  rowDisabled: { opacity: 0.45, cursor: 'default' },
  hint: { fontSize: 11, lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary,#8b93a1)' },
};

/**
 * 工作位置选择器的 chip（注册在 `conversation.hero.options`）。
 *
 * chip 显示当前这台机器的展示名；点击展开「工作位置」菜单（在
 * `shell.overlay` 里 portal 出来，规避 hero 行的裁剪）。
 * @param {{t: (key: string, vars?: object) => string}} props 文案函数
 * @returns {ReactNode} chip
 */
function RelayLocationChip({ t }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  const compact = useCompact();
  // 老 host / 未启用 relay：没有 peers 清单 → 不显示这个控件
  if (!entries || !entries.hasRelay) return null;
  const name = entries.current.name || entries.self || '';
  return h('span', { style: { display: 'inline-flex', alignItems: 'center', minWidth: 0, maxWidth: compact ? 'min(48vw, 100%)' : undefined }, 'data-dsh-relay-location': '' },
    h('button', {
      type: 'button', style: compact ? { ...LOC.chip, minHeight: 44, minWidth: 44, maxWidth: '100%' } : LOC.chip, 'aria-haspopup': 'menu', 'aria-expanded': menuOpen,
      'data-open': menuOpen ? '' : undefined,
      title: t(entries.viaRelay ? 'currentVia' : 'currentMachine', { name }),
      onClick: (e) => {
        const next = !menuOpen;
        setLocationMenu(next, next ? (e.currentTarget ?? null) : null);
      },
    },
      h(MonitorIcon, { size: 14 }),
      h('span', { style: { fontWeight: 600, ...(compact ? ellipsis : {}) } }, name)));
}

/**
 * 「工作位置」菜单面板（注册在 `shell.overlay`，portal 到 document.body）。
 *
 * 三段式：当前机器 → 此计算机 → 分隔线 + 每台其他机器 → 底部切换提示。
 * @param {{t: (key: string, vars?: object) => string, useDocumentPortal?: () => any}} props 文案与 portal
 * @returns {ReactNode} 面板
 */
function RelayLocationPanel({ t, useDocumentPortal }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  // Hook 必须无条件调用（早退只能发生在它们之后）
  const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null;
  // Soft keyboards and pinch zoom can change the visible area without resizing the document.
  const [, resize] = useState(0);
  useEffect(() => {
    if (!menuOpen || typeof window === 'undefined') return;
    const update = () => resize(i => i + 1);
    const viewport = window.visualViewport;
    const off = watchSize(update);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => {
      off();
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
    };
  }, [menuOpen]);
  // relay 被停用（self 变空）时把菜单收掉：否则面板会变成一个点不动的孤儿
  useEffect(() => {
    if (menuOpen && (!entries || !entries.hasRelay)) setLocationMenu(false);
  }, [menuOpen, entries]);
  // 点面板外 / chip 外关闭
  useEffect(() => {
    if (!menuOpen || typeof document === 'undefined') return undefined;
    const onDown = (e) => {
      const target = e.target;
      if (target && typeof target.closest === 'function'
        && (target.closest('[data-dsh-relay-location-panel]') || target.closest('[data-dsh-relay-location]'))) return;
      setLocationMenu(false);
    };
    const onKey = e => {
      if (e.key === 'Escape') setLocationMenu(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menuOpen]);
  if (!menuOpen || !entries || !entries.hasRelay) return null;
  const r = locationStore.anchor?.getBoundingClientRect?.();
  const win = typeof window === 'undefined' ? null : window;
  const view = win?.visualViewport;
  const x = (view?.offsetLeft || 0) + 8, y = (view?.offsetTop || 0) + 8;
  const w = (view?.width || win?.innerWidth || 1024) - 16;
  const hgt = (view?.height || win?.innerHeight || 768) - 16;
  const compact = compactLayout() || w < 360;
  const width = Math.min(w, 360);
  const left = Math.max(x, Math.min(r?.left ?? Infinity, x + w - width));
  const above = r?.top - 6 - y, below = y + hgt - r?.bottom - 6;
  const flip = below < 220 && above >= 180 && above > below && above <= hgt;
  const down = !flip && below >= 150 && below <= hgt;
  const panelStyle = {
    ...LOC.panel, boxSizing: 'border-box', minWidth: Math.min(width, 280), maxWidth: width,
    width: compact ? width : undefined, left, top: flip ? r.top - 6 : down ? r.bottom + 6 : y,
    transform: flip ? 'translateY(-100%)' : undefined, maxHeight: flip ? above : down ? below : hgt,
    overflowY: 'auto', overscrollBehavior: 'contain', overflowWrap: 'anywhere',
  };
  const row = compact ? { ...LOC.row, minHeight: 44, boxSizing: 'border-box' } : LOC.row;
  const body = h('div', {
    role: 'menu', style: panelStyle, 'data-dsh-relay-location-panel': '',
    onClick: (e) => e.stopPropagation(),
  },
    // 第一段：当前机器
    h('div', { style: { ...LOC.hint, padding: '2px 8px 8px' } },
      t(entries.viaRelay ? 'currentVia' : 'currentMachine', { name: entries.current.name || entries.self || '' })),
    entries.desk ? h('button', {
      type:'button', role:'menuitem', style:{...row,fontWeight:600},
      'data-dsh-open-desk':'', onClick:()=>openDesk(),
    }, h(MonitorIcon,{size:14}),t('desk')) : null,
    // 第二段：此计算机（当前 relay 客户端自己）→ 高亮、无操作
    h('button', {
      type: 'button', role: 'menuitem', disabled: true, style: row,
      'data-current': '', 'data-dsh-relay-location-row': 'this-computer',
    },
      h(MonitorIcon, { size: 14 }),
      h('span', { style: { flex: 1, fontWeight: 600 } }, t('thisComputer')),
      h('span', { style: LOC.hint }, '●')),
    // 第三段：其他机器
    entries.remotes.length
      ? h('div', { style: { height: 1, background: 'var(--dsw-alias-border-l2,#e5e7eb)', margin: '6px 0' } })
      : null,
    entries.remotes.map((peer) => h('button', {
      type: 'button', role: 'menuitem', disabled: !peer.selectable,
      style: { ...row, ...(peer.selectable ? {} : LOC.rowDisabled) },
      'data-dsh-relay-location-row': peer.id,
      'data-online': peer.online ? 'true' : 'false',
      title: peer.session ? t('desk') : peer.os || undefined,
      'data-session-device': peer.session ? 'true' : undefined,
      onClick: () => {
        if (!peer.selectable) return;
        if (peer.session) return openDesk(peer.id);
        setLocationMenu(false);
        switchMachine(peer.id, t);
      },
    },
      h(MonitorIcon, { size: 14 }),
      h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
        `${t('remoteHint')} ${peer.name || peer.id}`),
      peer.session ? h('span',{style:LOC.hint},t('desk'))
        : entries.desk && peer.online ? h('span',{style:LOC.hint},t('wholeDevice'))
        : peer.os ? h('span', { style: LOC.hint }, peer.os) : null,
      peer.online ? null : h('span', { style: LOC.hint }, t('offlineBadge')))),
    // 根据当前页面的访问方式提示切换行为。
    h('div', { style: { ...LOC.hint, padding: '8px 8px 2px', borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)', marginTop: 6 } },
      entries.desk ? t('deskHint') : t(!entries.origin ? 'noRelayAddress' : entries.viaRelay ? 'switchHint' : 'openInBrowser')));
  if (Portal) return h(Portal, null, body);
  return body;
}

/**
 * 页面级「你正在访问哪台机器」指示（注册在 `conversation.header.leading`）。
 *
 * 桌面和直连 Web 也会收到 self，只有中继页面显示此指示。
 * @param {{t: (key: string, vars?: object) => string}} props 文案函数
 * @returns {ReactNode} 指示
 */
function RelayOriginBadge({ t }) {
  const compact = useCompact();
  const entries = useLocationEntries();
  if (!entries?.hasRelay || !entries.viaRelay) return null;
  const name = entries.current.name || entries.self || '';
  return h('span', { style: compact ? { ...LOC.badge, maxWidth: 'min(42vw, 100%)', minWidth: 0 } : LOC.badge, title: t('originBadge', { name }), 'data-dsh-relay-origin': '' },
    h(MonitorIcon, { size: 12 }),
    h('span', {style: compact ? ellipsis : undefined}, t('originBadge', { name })));
}

function Switch(on, onClick, compact, label) {
  const background = on ? 'var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))' : 'var(--dsw-alias-border-l2,#d1d5db)';
  return h('button', { type: 'button', role: 'switch', 'aria-label': label, 'aria-checked': !!on, onClick,
    style: { display: 'grid', placeItems: 'center', flexShrink: 0, width: compact ? 44 : 38, height: compact ? 44 : 20,
      border: 'none', padding: 0, cursor: 'pointer', background: 'transparent' } },
    h('span', { style: { position: 'relative', display: 'block', width: 38, height: 20, borderRadius: 10, background } },
      h('span', { style: { position: 'absolute', top: 2, left: on ? 19 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff' } })));
}

function RelaySettingsTab({ rpcCall, t }) {
  const compact = useCompact();
  const S = compact ? phoneStyles : desktopStyles;
  const tf = (key, vars) => { let s = t(key); if (vars) for (const [k, v] of Object.entries(vars)) s = String(s).split(`{${k}}`).join(String(v)); return s; };
  const localeEn = t('localeTag') === 'en';
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cfgEdit, setCfgEdit] = useState(null);
  const [pinEdit, setPinEdit] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const toastT = useRef(null);
  const showToast = (m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2000); };

  const call = async (ep, payload) => {
    const r = await rpcCall(ep, payload);
    if (!r?.ok) throw new Error(r?.error?.message ?? 'RPC failed');
    return r.value;
  };
  const poll = async () => {
    try { setSt(redactStatus(await call(RELAY_ENDPOINTS.status, {}))); } catch { /* 忽略 */ }
    try { const d = await call(RELAY_ENDPOINTS.tunnelDetect, {}); setTools(Array.isArray(d?.tools) ? d.tools : []); } catch { /* 忽略 */ }
  };
  useEffect(() => { poll(); const t2 = setInterval(poll, 3000); return () => clearInterval(t2); }, []);

  const errText = (m) => { const s = String(m ?? ''); const i = s.indexOf(' | '); return i < 0 ? s : (localeEn ? s.slice(i + 3) : s.slice(0, i)).trim(); };
  const apply = async (fn) => { setBusy(true); setError(null); try { setSt(redactStatus(await fn())); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const applyTunnel = async (fn) => { setBusy(true); setTunnelErr(null); try { setSt(redactStatus(await fn())); } catch (e) { setTunnelErr(e.message); } finally { setBusy(false); } };
  const copy = (text) => { try { navigator.clipboard.writeText(text); showToast('✓'); } catch { /* 忽略 */ } };

  // ---- 接入方式与状态 ----
  const mode = st?.mode ?? 'lan';
  const [view, setView] = useState(null); // 只切换展示的配置区，不代表已启用
  const effView = view ?? (mode === 'tunnel' ? 'tunnel' : 'relay');
  const rs = st?.relayState ?? {};
  const phase = rs.phase ?? 'idle';
  const cfg = st?.relayConfig ?? { url: '', tokenSet: false };
  const ts = st?.tunnelState ?? { phase: 'idle' };
  const wanOn = st?.relayRunning === true;
  const tunnelOn = st?.tunnelRunning === true;
  const wanConfigured = Boolean(cfg.url);
  const enroll = st?.enroll ?? { phase: 'idle', detail: '' };

  let bannerText; let bannerColor;
  if (mode === 'tunnel') {
    bannerText = (ts.phase === 'running' ? t('tunnelStateRunning') : ts.phase === 'starting' ? t('tunnelStateStarting') : ts.phase === 'backoff' ? t('tunnelStateBackoff') : ts.phase === 'error' ? t('tunnelStateError') : t('tunnelStateIdle'))
      + (ts.tool ? ` · ${ts.tool}` : '');
    bannerColor = TUNNEL_STATE_COLORS[ts.phase] ?? TUNNEL_STATE_COLORS.idle;
  } else if (mode === 'relay') {
    bannerText = phase === 'ready' ? t('stReady') : phase === 'reconnecting' ? t('stReconnecting') : phase === 'connecting' ? t('stConnecting') : phase === 'token-revoked' ? t('stRevoked') : phase === 'error' ? t('stError') : t('stIdle');
    bannerColor = STATE_COLORS[phase] ?? STATE_COLORS.idle;
  } else {
    bannerText = t('stIdle');
    bannerColor = STATE_COLORS.idle;
  }
  if (!wanOn && !tunnelOn && enroll.phase === 'pending') {
    bannerText = t('enrollPending');
    bannerColor = STATE_COLORS.connecting;
  }
  const errOf = (m) => h('div', { style: S.err }, t('errPrefix') + errText(m));

  const savePin = async (which) => { try { setSt(redactStatus(await call(RELAY_ENDPOINTS.pinSetCustom, { which, value: pinEdit?.value ?? '' }))); setPinEdit(null); } catch (e) { setPinEdit((c) => ({ ...c, err: e.message })); } };
  // 密码默认掩码显示，点「显示」才可见（防止旁人屏幕偷窥/截图泄露）
  const [pinReveal, setPinReveal] = useState({});
  // 服务端地址同样默认掩码：点击文本本体切换显示（无独立按钮）
  const [urlReveal, setUrlReveal] = useState(false);
  const maskableUrl = (url) => h('div', {
    style: { ...S.url, cursor: 'pointer', userSelect: 'none', ...(compact ? { minHeight: 44, display: 'grid', alignItems: 'center' } : {}) },
    title: urlReveal ? t('hide') : t('reveal'),
    onClick: () => setUrlReveal((v) => !v),
  }, url ? (urlReveal ? url : String(url).replace(/^(https?:\/\/).+$/i, '$1••••••••••••')) : '—');
  const pinBlock = (which, value, custom, desc) => h('div', { style: { marginTop: 10 } },
    h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' } },
      h('span', { style: { ...S.field, fontWeight: 600 } }, t('pinTitle')),
      custom ? h('span', { style: S.muted }, '✓') : null),
    h('div', { style: S.muted }, desc),
    pinEdit?.which === which
      ? h('div', { style: { display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', flexWrap: compact ? 'wrap' : undefined } },
        h('input', { style: { ...S.input, width: 120, marginTop: 0, textAlign: 'center', letterSpacing: 3, fontSize: compact ? 16 : 15 }, maxLength: 8, autoFocus: true, value: pinEdit.value ?? '',
          onChange: (e) => setPinEdit((c) => ({ ...c, value: e.target.value.replace(/[^a-zA-Z0-9]/g, '') })),
          onKeyDown: (e) => { if (e.key === 'Enter') savePin(which); if (e.key === 'Escape') setPinEdit(null); } }),
        h('button', { style: S.mini, onClick: () => savePin(which) }, '✓'),
        h('button', { style: S.mini, onClick: () => setPinEdit(null) }, '✕'),
        pinEdit.err ? errOf(pinEdit.err) : null)
      : h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: compact ? 'wrap' : undefined } },
        h('span', { style: { ...S.pin, fontFamily: pinReveal[which] ? S.pin.fontFamily : 'inherit', letterSpacing: pinReveal[which] ? S.pin.letterSpacing : 2 } },
          pinReveal[which] ? (value ?? '········') : '········'),
        h('button', { style: S.mini, onClick: () => setPinReveal((c) => ({ ...c, [which]: !c[which] })) },
          pinReveal[which] ? t('hide') : t('reveal')),
        h('button', { style: S.mini, onClick: () => setPinEdit({ which, value: '' }) }, t('customize')),
        which === 'lan' || compact ? null : h('span', { style: S.muted }, t('pinDesc'))));

  const saveCfg = async (andStart) => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.relaySetConfig, { url: cfgEdit?.url ?? '', token: cfgEdit?.token ?? '' })));
      setCfgEdit(null);
      if (andStart) setSt(redactStatus(await call(RELAY_ENDPOINTS.relayStart, { confirm: true })));
    } catch (e) { setCfgEdit((c) => ({ ...c, err: e.message })); }
  };

  // —— 一键接入（准入审批）——
  const [enrollForm, setEnrollForm] = useState({ url: null, code: '' });
  const [manualMode, setManualMode] = useState(false);
  const enrollUrl = cfg.customCa ? cfg.url : (enrollForm.url ?? cfg.url);
  const doEnroll = () => {
    if (!enrollUrl) return;
    setEnrollForm(form => ({ ...form, code: '' }));
    void apply(() => call(RELAY_ENDPOINTS.relayEnroll, { url: enrollUrl, code: enrollForm.code }));
  };
  const enrollActive = ['submitting', 'pending', 'approved'].includes(enroll.phase);
  const enrollStatusLine = (enroll.phase === 'idle' || !enroll.detail) ? null
    : enroll.phase === 'done' || enroll.phase === 'approved'
      ? h('div', { style: { ...S.ok, marginTop: 8 } }, '✓ ' + errText(enroll.detail))
      : h('div', { style: { marginTop: 8 } },
        h('div', { style: enrollActive ? S.warn : S.err }, errText(enroll.detail)),
        enroll.phase === 'pending' && /^[a-f0-9]{64}$/.test(enroll.fingerprint)
          ? h('div', { style: { marginTop: 8 } },
            h('div', { style: S.muted }, t('enrollFingerprint')),
            h('code', { style: { display: 'block', overflowWrap: 'anywhere', userSelect: 'text', margin: '4px 0' } }, enroll.fingerprint),
            h('button', { style: S.mini, onClick: () => copy(enroll.fingerprint) }, t('copy'))) : null,
        enrollActive ? h('button', { style: { ...S.mini, marginTop: 6 }, onClick: () => apply(() => call(RELAY_ENDPOINTS.relayEnrollCancel, {})) }, t('cancelEnroll')) : null);
  const enrollFormBlock = h('div', null,
    h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t('enrollTitle')),
    h('div', { style: S.field }, t('cfgStep1')),
    h('input', { style: S.input, placeholder: t('serverPlaceholder'), value: enrollUrl, readOnly: cfg.customCa || enrollActive, autoFocus: !cfg.customCa,
      onChange: (e) => setEnrollForm((c) => ({ ...c, url: e.target.value.trim() })) }),
    cfg.customCa ? h('div', { style: S.muted }, t('caOnHost')) : null,
    !enrollActive ? h('div', { style: { ...S.field, marginTop: 8 } }, t('enrollCodeLabel')) : null,
    !enrollActive ? h('input', { style: S.input, type: 'password', autoComplete: 'off', placeholder: t('enrollCodePh'), value: enrollForm.code,
      onChange: (e) => setEnrollForm((c) => ({ ...c, code: e.target.value.trim() })) }) : null,
    !enrollActive ? h('div', { style: { display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' } },
      h('button', { style: S.primary, disabled: busy || !enrollUrl || enrollActive, onClick: doEnroll }, t('enrollBtn')),
      h('span', { style: S.muted }, t('enrollHint'))) : null,
    enrollStatusLine);

  const wanCfgForm = h('div', null,
    h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t('cfgTitle')),
    h('div', { style: S.field }, t('cfgStep1')),
    h('input', { style: S.input, placeholder: t('serverPlaceholder'), value: cfgEdit?.url ?? '', readOnly: cfg.customCa, autoFocus: true,
      onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() })) }),
    h('div', { style: { ...S.field, marginTop: 10 } }, t('cfgStep2')),
    h('input', { style: { ...S.input, fontFamily: 'ui-monospace,Menlo,monospace' }, type: 'password', placeholder: t('tokenPlaceholder'), value: cfgEdit?.token ?? '',
      onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() })) }),
    h('div', { style: { display: 'flex', gap: 8, marginTop: 12 } },
      h('button', { style: S.primary, disabled: busy, onClick: () => saveCfg(true) }, busy ? t('opening') : t('cfgSave'))));

  const wanHead = h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 } },
    h('div', null,
      h('div', { style: { ...S.field, fontWeight: 600 } }, t('cfgCurrent')),
      maskableUrl(cfg.url)),
    h('button', { style: S.mini, onClick: () => setCfgEdit({ url: cfg.url ?? '', token: '', err: null }) }, t('cfgEdit')));

  const wanEditForm = h('div', { style: { marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)' } },
    h('div', { style: S.field }, t('cfgStep1')),
    h('input', { style: S.input, value: cfgEdit?.url ?? '', readOnly: cfg.customCa, onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() })) }),
    h('div', { style: { ...S.field, marginTop: 8 } }, t('cfgStep2')),
    h('input', { style: { ...S.input, fontFamily: 'ui-monospace,Menlo,monospace' }, type: 'password', placeholder: cfg.tokenSet ? '••••••••' : t('tokenPlaceholder'), value: cfgEdit?.token ?? '', onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() })) }),
    h('div', { style: { display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' } },
      h('button', { style: S.mini, onClick: () => saveCfg(false) }, t('cfgSaveOnly')),
      h('button', { style: S.mini, onClick: () => setCfgEdit(null) }, t('cancel')),
      cfgEdit?.err ? errOf(cfgEdit.err) : null));

  const wanStart = h('div', { style: { marginTop: 12 } },
    h('div', { style: S.muted }, t('wanOffHint')),
    h('button', { style: { ...S.primary, marginTop: 8 }, disabled: busy, onClick: () => apply(() => call(RELAY_ENDPOINTS.relayStart, { confirm: true })) }, busy ? t('opening') : t('openRelay')));

  let wanQr = null;
  if (wanOn && st?.relayUrl) {
    wanQr = h('div', { style: { ...S.grid2, marginTop: 12 } },
      h('img', { src: st.relayQr, alt: 'QR', style: S.qr }),
      h('div', null,
        maskableUrl(st.relayUrl),
        h('div', { style: { ...S.muted, margin: '4px 0 10px' } }, t('qrHintWan')),
        rs.server?.portal ? h('div', { style: { ...S.muted, marginBottom: 10 } }, t('qrHintPortal')) : null,
        h('button', { style: S.mini, onClick: () => copy(st.relayUrl) }, t('copy')),
        rs.server?.phone !== undefined ? h('div', { style: { ...S.muted, marginTop: 10 } }, tf('serverStats', { phone: rs.server.phone, idle: rs.server.idle ?? '—' })) : null,
        pinBlock('public', st.accessToken, st.publicPinCustom, t('pinDesc'))));
  }

  const toggleManual = h('div', { style: { marginTop: 10 } },
    h('button', { style: S.mini, onClick: () => setManualMode((m) => !m) },
      manualMode ? t('enrollBack') : t('manualToken')));

  const manualEntry = (manualMode || (wanConfigured && cfg.tokenSet) || cfgEdit)
    ? h('div', { style: { marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)' } },
      wanConfigured && (manualMode || cfg.tokenSet) && !cfgEdit ? wanHead : null,
      cfgEdit ? wanEditForm : null,
      manualMode && !wanConfigured && !cfgEdit ? wanCfgForm : null)
    : null;

  // 密钥失效横幅：明确告知 + 一键转申请流程（不再傻重试）
  const revokedBanner = phase === 'token-revoked' && !wanOn
    ? h('div', { style: { ...S.err, marginTop: 8, lineHeight: 1.6 } },
      h('div', null, t('stRevoked')),
      h('div', { style: { marginTop: 6 } }, t('revokedHint')))
    : null;

  const wanBlock = h('div', { style: S.card },
    revokedBanner,
    !wanOn ? h('div', null, enrollFormBlock, !enrollActive ? toggleManual : null, !enrollActive ? manualEntry : null) : wanHead,
    wanOn && cfgEdit ? wanEditForm : null,
    !wanOn && wanConfigured && cfg.tokenSet && !enrollActive ? wanStart : null,
    wanOn ? wanQr : null);

  // ---------- frp 隧道（模式 B）：只填必填项，启动前先真实验证 ----------

  const [tools, setTools] = useState([]);
  const [tunnelErr, setTunnelErr] = useState(null);
  const [tform, setTform] = useState(null); // { binPath, cfg: {…} } 本地编辑态
  const tformInit = useRef(false);
  useEffect(() => {
    if (!st || tformInit.current) return;
    tformInit.current = true;
    const tc = st.tunnelConfig ?? { binPath: '', config: {} };
    setTform({ binPath: tc.binPath ?? '', cfg: { ...(tc.config ?? {}) } });
  }, [st]);

  const frpTool = Array.isArray(tools) ? (tools.find((x) => x.id === 'frp') ?? null) : null;
  const setTcfg = (key, value) => setTform((c) => ({ ...c, cfg: { ...c.cfg, [key]: value } }));

  const field = (label, key, opts = {}) => h('div', { style: { marginTop: 8 } },
    h('div', { style: S.field }, label),
    h('input', { style: S.input, type: opts.type ?? 'text', placeholder: opts.ph ?? '', value: tform?.cfg?.[key] ?? '',
      onChange: (e) => setTcfg(key, e.target.value) }));

  const frpForm = h('div', null,
    field(t('fServerAddr'), 'serverAddr', { ph: t('fServerAddrPh') }),
    field(t('fToken'), 'token', { type: 'password', ph: t('tokenPlaceholder') }),
    field(t('fRemotePort'), 'remotePort', { ph: t('fRemotePortPh') }));

  const tunnelSavePayload = () => {
    const out = {};
    for (const [k, v] of Object.entries(tform?.cfg ?? {})) out[k] = (v === '' || v == null) ? null : v; // 空串=删除该字段
    return { binPath: String(tform?.binPath ?? '').trim(), config: out };
  };
  const saveTunnelCfg = async () => call(RELAY_ENDPOINTS.tunnelSetConfig, tunnelSavePayload());

  // ---- 验证状态与流程：先存配置，再真实连接 frps 测试登录 ----
  const [vState, setVState] = useState({ running: false, ok: null, detail: '', url: '' });
  const runValidation = async () => {
    setVState({ running: true, ok: null, detail: '', url: '' });
    try {
      await saveTunnelCfg();
      const r = await call(RELAY_ENDPOINTS.tunnelValidate, {});
      setVState({ running: false, ok: r.ok === true, detail: r.detail ?? '', url: r.url ?? '' });
      return r.ok === true;
    } catch (e) {
      setVState({ running: false, ok: false, detail: e.message, url: '' });
      return false;
    }
  };
  // 启动 = 验证 → 通过才启动；启动本身的错误走 tunnelErr 展示
  const startTunnelFlow = async () => {
    const okToStart = await runValidation();
    if (!okToStart) return null;
    return call(RELAY_ENDPOINTS.tunnelStart, { confirm: true });
  };

  const vLine = vState.running
    ? h('div', { style: { ...S.warn, marginTop: 10 } }, t('vRunning'))
    : vState.ok === true
      ? h('div', { style: { ...S.ok, marginTop: 10 } }, '✓ ' + (vState.url ? `${t('vOkUrl')}：${vState.url}` : t('vOkNoUrl')))
      : vState.ok === false
        ? h('div', { style: { ...S.err, marginTop: 10 } }, t('vFail') + errText(vState.detail))
        : h('div', { style: { ...S.muted, marginTop: 10 } }, t('vHint'));

  // ---- frpc 缺失：一键托管下载；装好自动接着验证（并清掉安装前的陈旧验证错误） ----
  const [iState, setIState] = useState({ running: false, ok: null, detail: '' });
  const installFlow = async () => {
    setIState({ running: true, ok: null, detail: '' });
    try {
      const r = await call(RELAY_ENDPOINTS.tunnelInstall, {});
      setIState({ running: false, ok: true, detail: r.binPath ?? '' });
      setVState({ running: false, ok: null, detail: '', url: '' });
      await runValidation();
    } catch (e) {
      setIState({ running: false, ok: false, detail: e.message });
    }
  };
  // 展示条件：探测确认缺失，或验证/安装报过「找不到 frpc」类错误
  const binMissing = (frpTool && frpTool.available === false)
    || iState.running || iState.ok !== null
    || (vState.ok === false && /frpc|not found|未找到/i.test(vState.detail));
  const binBlock = binMissing ? h('div', { style: { marginTop: 10, padding: '10px 12px', border: '1px dashed var(--dsw-alias-border-l2,#d1d5db)', borderRadius: 8 } },
    h('div', { style: S.muted }, t('installHint')),
    h('div', { style: { display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' } },
      h('button', { style: { ...S.mini, fontWeight: 700 }, disabled: busy || iState.running, onClick: () => applyTunnel(installFlow) },
        iState.running ? t('installRunning') : t('installBtn')),
      h('a', { href: 'https://gofrp.org/zh-cn/docs/download/', target: '_blank', rel: 'noreferrer', style: S.link }, t('tunnelDownload'))),
    iState.ok === true ? h('div', { style: { ...S.ok, marginTop: 8 } }, t('installOk')) : null,
    iState.ok === false ? h('div', { style: { ...S.err, marginTop: 8 } }, t('installFail') + errText(iState.detail)) : null) : null;

  const tunnelStatusLine = h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 } },
    h('span', { style: { width: 8, height: 8, borderRadius: '50%', background: TUNNEL_STATE_COLORS[ts.phase] ?? TUNNEL_STATE_COLORS.idle, flexShrink: 0 } }),
    h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary,#6b7280)' } },
      (ts.phase === 'running' ? t('tunnelStateRunning') : ts.phase === 'starting' ? t('tunnelStateStarting') : ts.phase === 'backoff' ? t('tunnelStateBackoff') : ts.phase === 'error' ? t('tunnelStateError') : t('tunnelStateIdle'))
      + (ts.detail ? ` · ${errText(ts.detail)}` : '')));

  const [tAdvOpen, setTAdvOpen] = useState(false);
  const inletText = `127.0.0.1:${st?.tunnelInletPort ?? ''}`;
  const tunnelAdv = h('div', { style: { marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)' } },
    h('button', { style: S.mini, onClick: () => setTAdvOpen((v) => !v) }, (tAdvOpen ? '▾ ' : '▸ ') + t('advTunnel')),
    tAdvOpen ? h('div', { style: { marginTop: 8 } },
      h('div', { style: S.field }, t('fBinPath')),
      h('input', { style: { ...S.input, fontFamily: 'ui-monospace,Menlo,monospace' }, placeholder: '/usr/local/bin/frpc', value: tform?.binPath ?? '',
        onChange: (e) => setTform((c) => ({ ...c, binPath: e.target.value.trim() })) }),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 } },
        h('span', { style: { ...S.url, fontSize: 13 } }, st?.tunnelInletPort ? inletText : '—'),
        st?.tunnelInletPort ? h('button', { style: S.mini, onClick: () => copy(inletText) }, t('copy')) : null),
      h('div', { style: { ...S.muted, marginTop: 6 } }, t('advTunnelDesc'))) : null);

  const tunnelRunning = tunnelOn || ['starting', 'backoff'].includes(ts.phase);
  const tunnelBlock = h('div', { style: S.card },
    // 状态区：URL + 二维码 + 状态行 + 停止（运行/启动中/退避/报错时展示）
    (ts.phase !== 'idle' || tunnelOn) ? h('div', null,
      st?.tunnelUrl ? h('div', { style: { ...S.grid2, marginTop: 4 } },
        h('img', { src: st.tunnelQr, alt: 'QR', style: S.qr }),
        h('div', null,
          maskableUrl(st.tunnelUrl),
          h('div', { style: { ...S.muted, margin: '4px 0 10px' } }, t('qrHintWan')),
          h('button', { style: S.mini, onClick: () => copy(st.tunnelUrl) }, t('copy')),
          h('div', { style: { ...S.warn, marginTop: 8 } }, '⚠ ' + t('warnPlainTcp')),
          pinBlock('public', st.accessToken, st.publicPinCustom, t('pinDesc')))) : null,
      tunnelStatusLine,
      ts.phase === 'backoff' && ts.attempts ? h('div', { style: { ...S.warn, marginTop: 6 } }, tf('retryInfo', { n: ts.attempts, s: ts.nextRetryAt ? Math.max(0, Math.ceil((ts.nextRetryAt - Date.now()) / 1000)) : '—' })) : null,
      h('div', { style: { display: 'flex', gap: 8, marginTop: 10, alignItems: 'center' } },
        h('button', { style: { ...S.mini, ...S.danger }, disabled: busy, onClick: () => applyTunnel(() => call(RELAY_ENDPOINTS.tunnelStop, {})) }, t('stopRelay')),
        tunnelRunning ? h('span', { style: S.muted }, t('tunnelRunningHint')) : null),
      tunnelErr ? errOf(tunnelErr) : null) : null,
    // 配置区：未运行（或报错待修）时展示
    !tunnelRunning ? h('div', { style: (ts.phase !== 'idle' || tunnelOn) ? { marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)' } : null },
      tform ? h('div', null,
        binBlock,
        frpForm,
        vLine,
        h('div', { style: { display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' } },
          h('button', { style: S.mini, disabled: busy || vState.running, onClick: () => applyTunnel(runValidation) }, t('vBtn')),
          h('button', { style: S.primary, disabled: busy || vState.running, onClick: () => applyTunnel(startTunnelFlow) }, busy || vState.running ? t('opening') : t('tunnelStart'))),
        tunnelAdv) : null) : null);

  // ---------- 仅局域网行（外网通道状态摘要 + 一键全停） ----------
  const wanActiveMode = mode === 'relay' && wanOn ? 'relay' : mode === 'tunnel' && tunnelOn ? 'tunnel' : null;
  const lanSummaryRow = h('div', { style: { ...S.card, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8, padding: '9px 14px' } },
    h('span', { style: S.muted },
      wanActiveMode === 'relay' ? t('lanSummaryRelay')
        : wanActiveMode === 'tunnel' ? t('lanSummaryTunnel')
        : t('lanSummaryOff')),
    wanActiveMode ? h('button', { style: { ...S.mini, ...S.danger }, disabled: busy,
      onClick: () => apply(async () => { await call(RELAY_ENDPOINTS.relayStop, {}); return call(RELAY_ENDPOINTS.tunnelStop, {}); }) }, t('stopAllWan')) : null);

  // ---------- 接入方式卡片（点击只切换视图；高亮 = 当前启用的方式） ----------
  const modeCard = (id, title, desc) => h('div', {
    role: 'button', tabIndex: 0,
    onClick: () => setView(id),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') setView(id); },
    style: { ...S.card, cursor: 'pointer', ...(mode === id ? { borderLeft: '3px solid var(--dsw-alias-brand-primary,#4f6ef7)', background: 'var(--dsw-alias-bg-layer-2,rgba(79,110,247,.06))' } : {}) } },
  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 } },
    h('span', { style: { ...S.field, fontWeight: 700, fontSize: 13 } }, title),
    wanActiveMode === id ? h('span', { style: { fontSize: 11, fontWeight: 700, color: 'var(--dsw-alias-brand-primary,#4f6ef7)', whiteSpace: 'nowrap' } }, `● ${t('modeActive')}`) : null),
  h('div', { style: { ...S.muted, marginTop: 4 } }, desc));

  const lanBlock = h('div', { style: S.card },
    st?.lanEnabled === false
      ? h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
        h('span', { style: S.muted }, t('lanOff')), Switch(false, () => apply(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: true })), compact, t('lanSwitch')))
      : h('div', null,
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
          h('span', { style: { ...S.field, fontWeight: 600 } }, t('lanSwitch')), Switch(true, () => apply(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: false })), compact, t('lanSwitch'))),
        st?.lanUrl ? h('div', { style: { ...S.grid2, marginTop: 10 } },
          h('img', { src: st.lanQr, alt: 'QR', style: S.qr }),
          h('div', null,
            h('div', { style: { ...S.url, fontSize: 13 } }, st.lanUrl),
            h('div', { style: { ...S.muted, margin: '4px 0 8px' } }, t('qrHintLan')),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('span', { style: { ...S.field, fontWeight: 600 } }, t('lanAuthSwitch')), Switch(st.lanAuthEnabled !== false, () => apply(() => call(RELAY_ENDPOINTS.lanAuthSetEnabled, { on: st?.lanAuthEnabled === false })), compact, t('lanAuthSwitch'))),
            st.lanAuthEnabled !== false ? pinBlock('lan', st.lanToken, st.lanPinCustom, t('lanPinDesc')) : null))
          : h('div', { style: S.muted }, '…')));

  const advBlock = h('div', { style: S.card },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 } },
      h('span', { style: { ...S.field, fontWeight: 600 } }, t('advAddress')),
      h('select', { value: st?.lanIpOverride ?? '', style: { ...S.input, width: 'auto', marginTop: 0 }, onChange: (e) => apply(() => call(RELAY_ENDPOINTS.lanSetOverride, { ip: e.target.value })) },
        h('option', { value: '' }, t('auto')),
        (st?.lanCandidates ?? []).map((ip) => h('option', { key: ip, value: ip }, ip)))),
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--dsw-alias-border-l2,#e5e7eb)' } },
      h('span', { style: { ...S.field, fontWeight: 600, ...S.danger } }, t('reset')),
      h('button', { style: { ...S.mini, ...S.danger }, onClick: () => setDialog('reset') }, t('reset'))),
    h('div', { style: S.muted }, t('resetDesc')));

  const bannerStop = mode === 'relay' && wanOn
    ? h('button', { style: { ...S.mini, borderColor: 'rgba(255,255,255,.5)', color: '#fff', height: 28, fontSize: 12 }, onClick: () => apply(() => call(RELAY_ENDPOINTS.relayStop, {})) }, t('stopRelay'))
    : mode === 'tunnel' && (tunnelOn || ['starting', 'backoff', 'error'].includes(ts.phase))
      ? h('button', { style: { ...S.mini, borderColor: 'rgba(255,255,255,.5)', color: '#fff', height: 28, fontSize: 12 }, onClick: () => applyTunnel(() => call(RELAY_ENDPOINTS.tunnelStop, {})) }, t('stopRelay'))
      : null;

  return h('div', { style: S.wrap },
    h('div', { style: S.banner(bannerColor) },
      h('span', { style: S.dot() }),
      h('div', { style: { flex: 1 } },
        h('div', { style: { fontWeight: 700, fontSize: 15 } }, t('appTitle')),
        h('div', { style: { fontSize: 12, opacity: .9 } }, bannerText)),
      bannerStop),
    h('div', { style: S.body },
      h('div', { style: { ...S.muted, marginTop: -6, marginBottom: 4 } }, t('appSub')),
      mode === 'relay' && phase === 'reconnecting' && rs.attempts ? h('div', { style: { ...S.warn, marginBottom: 6 } }, tf('retryInfo', { n: rs.attempts, s: rs.nextRetryAt ? Math.max(0, Math.ceil((rs.nextRetryAt - Date.now()) / 1000)) : '—' })) : null,
      mode === 'tunnel' && ts.phase === 'backoff' && ts.attempts ? h('div', { style: { ...S.warn, marginBottom: 6 } }, tf('retryInfo', { n: ts.attempts, s: ts.nextRetryAt ? Math.max(0, Math.ceil((ts.nextRetryAt - Date.now()) / 1000)) : '—' })) : null,
      error ? h('div', { style: { ...S.err, marginBottom: 6 } }, t('errPrefix') + errText(error)) : null,
      Array.isArray(st?.sessionDevices) ? h('button', {
        type:'button', style:S.primary, onClick:()=>openDesk(), 'data-dsh-open-desk':'',
      }, t('desk')) : null,
      h('div', { style: S.sectionLabel }, t('secAccess')),
      h('div', { style: { display: 'grid', gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '1fr 1fr', gap: 8 } },
        modeCard('relay', t('modeRelay'), t('modeRelayDesc')),
        modeCard('tunnel', t('modeTunnel'), t('modeTunnelDesc'))),
      wanActiveMode || !enrollActive ? h('div', { style: { marginTop: 8 } }, lanSummaryRow) : null,
      h('div', { style: { marginTop: 8 } }, effView === 'relay' ? wanBlock : tunnelBlock),
      h('div', { style: S.sectionLabel }, t('secLan')), lanBlock,
      h('div', { style: S.sectionLabel }, t('adv')), advBlock),
    dialog === 'reset' ? h('div', { style: { position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 } },
      h('div', { style: { background: 'var(--dsw-alias-bg-layer-1,#fff)', borderRadius: 12, maxWidth: 400, width: '100%', padding: '20px 22px', ...(compact ? { boxSizing: 'border-box', maxHeight: '100%', overflowY: 'auto' } : {}) } },
        h('div', { style: { fontWeight: 700, fontSize: 15, marginBottom: 8 } }, t('resetTitle')),
        h('div', { style: { fontSize: 13, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary,#6b7280)' } }, t('resetBody')),
        h('div', { style: { display: 'flex', gap: 8, marginTop: 16 } },
          h('button', { style: { ...S.mini, flex: 1, height: 34, fontSize: 13 }, onClick: () => setDialog(null) }, t('cancel')),
          h('button', { style: { ...S.primary, flex: 1, background: 'var(--dsw-alias-state-error-primary,#dc2626)' }, onClick: async () => { setDialog(null); try { setSt(redactStatus(await call(RELAY_ENDPOINTS.relayReset, { confirm: true }))); setCfgEdit(null); showToast('✓'); } catch (e) { setError(e.message); } } }, t('confirm'))))) : null,
    toast ? h('div', { style: { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', zIndex: 10001, background: 'rgba(17,24,39,.92)', color: '#fff', borderRadius: 8, padding: '8px 14px', fontSize: 13 } }, toast) : null);
}

export function apply(ctx) {
  const rpcCall = (endpoint, payload, signal) => ctx.connection.rpc.call(RELAY_RPC_CHANNEL, endpoint, payload, signal);
  const call = async payload => {
    const reply = await rpcCall(RELAY_ENDPOINTS.session, payload);
    const result = reply?.ok && reply.value;
    if (!result?.ok) {
      const code = result?.code || 'UNAVAILABLE';
      throw Object.assign(new Error(code), {code});
    }
    return result.value;
  };
  if (installNativeChild(ctx,call)) return;
  let t = (key) => zh[key] ?? key;
  try {
    if (typeof ctx.locale?.register === 'function' && typeof ctx.locale?.bind === 'function') {
      // 只注册一次：LocaleRuntime.register 对同 namespace 的同 locale 二次注册会抛
      // （被下面的 catch 吞掉 → t 永远退回中文兜底，新 slot 的 en 文案出不来）。
      ctx.effect(() => ctx.locale.register('dsh-relay', { zh, en }), 'dsh-relay: locale dictionaries');
      const bound = ctx.locale.bind('dsh-relay');
      if (typeof bound === 'function') t = bound;
    }
  } catch { /* 回退中文 */ }
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      { name: 'settings.section', id: 'dsh-relay', order: 2, label: () => t('appTitle'), inject: () => ({ rpcCall, t }) },
      RelaySettingsTab,
    ));

  // ---------- P2：工作位置（切换整机） ----------
  //
  // 数据来源：relay.status 的 3s 轮询（已带 peers/self）。老 host / 老服务端没有
  // peers 帧 → self 为空 → 选择器与页面级指示都不显示，不报错。
  const pollLocation = async () => {
    try {
      const r = await rpcCall(RELAY_ENDPOINTS.status, {});
      if (r?.ok) setLocationStatus(redactStatus(r.value));
    } catch { /* 忽略 */ }
  };
  ctx.effect(() => {
    void pollLocation();
    const timer = setInterval(pollLocation, 3000);
    return () => clearInterval(timer);
  }, 'dsh-relay: location polling');

  // ① 工作位置选择器：新建会话行（hero）的紧凑选项。
  //    slot: kind=list / scope=session —— 只在有会话时渲染（与官方 remote-exec-host 同款落点）。
  try {
    ctx.slots.inject('conversation.hero.options', () =>
      ctx.slots.register(
        { name: 'conversation.hero.options', id: 'dsh-relay.location', order: 100, label: () => t('locationTitle'), locale: 'dsh-relay' },
        RelayLocationChip,
      ));
  } catch { /* 该 slot 未声明时静默跳过 */ }

  // ② 「工作位置」菜单面板：frame 级浮层，portal 到 document.body（规避 hero 行裁剪）。
  try {
    ctx.slots.inject('shell.overlay', () =>
      ctx.slots.register(
        { name: 'shell.overlay', id: 'dsh-relay.location-panel', order: 100, locale: 'dsh-relay' },
        RelayLocationPanel,
      ));
  } catch { /* 该 slot 未声明时静默跳过 */ }

  // One store per client. DSH unmounts the selected main slot when the user
  // opens a local conversation. Keep drafts in memory, never in localStorage.
  const desk = createSessionDesk(call);
  const notices = createNotices(call,t);
  ctx.slots.inject('shell.overlay', () => ctx.slots.register(
    {name:'shell.overlay',id:'dsh-relay.requests',order:101,locale:'dsh-relay'},
    () => {
      const entries = useLocationEntries();
      return entries?.desk && entries.hasRelay ? h(NoticeArea,{call,notices,t}) : null;
    },
  ));
  const navigate = key => ctx.layout?.selectPanel(key);
  const back = () => navigate(null);
  ctx.effect(() => {
    locationStore.navigate = navigate;
    return () => {
      if (locationStore.navigate === navigate) locationStore.navigate = null;
    };
  }, 'dsh-relay: panel navigation');
  const index = createMachineIndex(call);
  ctx.slots.inject('main', () => ctx.slots.register(
    { name: 'main', key: DEVICE_PANEL, locale: 'dsh-relay' },
    () => {
      const { desk:request } = useSyncExternalStore(subscribeLocation, getLocationSnapshot);
      return h(SessionDesk, {desk, t, request, onClose:back, policy:text=>h(DeviceSettings,{call,text,target:request?.preferences?request?.target:null,index,desk})});
    },
  ));
  ctx.slots.inject('sidebar.workspaces.header.action', () => ctx.slots.register(
    { name:'sidebar.workspaces.header.action', id:'dsh-relay.devices', order:40, locale:'dsh-relay' },
    ({busy}) => {
      const entries = useLocationEntries();
      if (!entries?.desk || !entries?.hasRelay) return null;
      return h(WorkspaceList, {desk,index,busy,t,onOpen:openDesk,self:entries.self,relayOrigin:entries.origin,
        renderUpdate:notices.renderUpdate,
        onLocal: id => ctx.uiWorkspace.openSession(id),
        onLocalNew: id => ctx.uiWorkspace.openWorkspace(id),
      });
    },
  ));

  // ③ 页面级「你正在访问哪台机器」指示：会话标题左侧。
  //    slot: kind=single / scope=root —— single 先到先得，被占则退 session.header.actions。
  //
  //    注意：single slot 的「已被占用」是在 **inject 回调内部** register 时才抛的
  //    （不在 apply() 时），所以不能在 apply() 外面 try/catch。用一个模块级
  //    幂等守卫：谁先注册成功谁生效，另一个落点自动让位。
  const originMount = { done: false };
  const registerOrigin = (slotName, extra) => {
    if (originMount.done) return undefined;
    try {
      const dispose = ctx.slots.register(
        { name: slotName, id: 'dsh-relay.origin', locale: 'dsh-relay', ...extra },
        RelayOriginBadge,
      );
      originMount.done = true;
      return dispose;
    } catch { return undefined; }
  };
  try {
    ctx.slots.inject('conversation.header.leading', () => {
      const dispose = registerOrigin('conversation.header.leading', {});
      if (dispose) return dispose;
      // leading 被别的 occupant 占了 → 退到 session.header.actions
      return ctx.slots.inject('conversation.session.header.actions', () =>
        registerOrigin('conversation.session.header.actions', { order: -10 }));
    });
    // leading 未被声明时的兜底（两条路径共用同一个幂等守卫，不会重复渲染）
    ctx.slots.inject('conversation.session.header.actions', () =>
      registerOrigin('conversation.session.header.actions', { order: -10 }));
  } catch { /* 两个 slot 都不可用时静默跳过 */ }
}

export { name, inject };
