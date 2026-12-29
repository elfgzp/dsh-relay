// dsh-relay 设置持久化（$DSH_HOME/dsh-relay/settings.json，0600）

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { isValidIpv4 } from './ip.mjs';

const SETTINGS_REL = join('dsh-relay', 'settings.json');

export function settingsPath() {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), SETTINGS_REL);
}

function read() {
  try {
    const raw = JSON.parse(readFileSync(settingsPath(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}

function write(s) {
  try {
    mkdirSync(dirname(settingsPath()), { recursive: true });
    writeFileSync(settingsPath(), JSON.stringify(s, null, 2), { mode: 0o600 });
  } catch { /* 忽略 */ }
  return s;
}

// ---- 局域网 ----
export const lanEnabled = () => read().lanEnabled !== false;
export function setLanEnabled(on) { const s = read(); s.lanEnabled = !!on; write(s); return s.lanEnabled; }

export const lanAuthEnabled = () => read().lanAuthEnabled !== false;
export function setLanAuthEnabled(on) { const s = read(); s.lanAuthEnabled = !!on; write(s); return s.lanAuthEnabled; }

export const lanIpOverride = () => read().lanIpOverride ?? '';
export function setLanIpOverride(value) {
  const ip = String(value ?? '').trim();
  if (ip && !isValidIpv4(ip)) throw new Error('局域网地址必须是 IPv4 | LAN address must be an IPv4');
  const s = read();
  if (ip) s.lanIpOverride = ip; else delete s.lanIpOverride;
  write(s);
  return ip;
}

// ---- PIN 自定义标记 ----
const PIN_KEYS = { public: 'publicPinCustom', lan: 'lanPinCustom' };
export function pinCustom(which) { return PIN_KEYS[which] ? read()[PIN_KEYS[which]] === true : false; }
export function setPinCustom(which, on) {
  const key = PIN_KEYS[which];
  if (!key) return false;
  const s = read();
  s[key] = !!on;
  write(s);
  return !!on;
}

// ---- NAS 中继 ----
export const relayEnabled = () => read().relayEnabled === true;
export function setRelayEnabled(on) { const s = read(); s.relayEnabled = !!on; write(s); return s.relayEnabled; }

export const relayUrl = () => read().relayUrl ?? '';
export function setRelayUrl(value) {
  const s = read();
  const v = String(value ?? '').trim();
  if (v) s.relayUrl = v; else delete s.relayUrl;
  write(s);
  return v;
}

export const relayCaFile = () => read().relayCaFile ?? '';

export const relayRedactNetwork = () => read().relayRedactNetwork === true;
export const relayToken = () => {
  const v = read().relayToken;
  return typeof v === 'string' ? v : '';
};
export function setRelayToken(value, { redactNetwork = false } = {}) {
  const v = String(value ?? '').trim();
  if (v && v.length < 16) {
    throw new Error('token 太短（至少 16 字符，建议 openssl rand -hex 24 生成） | token too short (min 16 chars)');
  }
  const s = read();
  if (v) s.relayToken = v; else delete s.relayToken;
  // Keep this preference on later rotations and reconnects.
  if (redactNetwork) s.relayRedactNetwork = true;
  write(s);
  return v;
}

// ---- 代理端口 ----
export function proxyPort() {
  const v = Number(read().proxyPort);
  return Number.isInteger(v) && v >= 1 && v <= 65535 ? v : 0;
}
export function setProxyPort(value) {
  const n = Number(value);
  const s = read();
  if (Number.isInteger(n) && n >= 1 && n <= 65535) s.proxyPort = n; else delete s.proxyPort;
  write(s);
  return proxyPort();
}

// ---- 接入方式 ----
// mode: 'relay'（自建中继服务端）| 'tunnel'（外接隧道）| 'lan'（仅局域网）。
// 兼容：老配置没有 mode 字段——relayEnabled=true 视为 'relay'，否则 'lan'，
// 保证 0.3.x 用户升级后自动恢复行为与升级前完全一致。
const MODES = new Set(['relay', 'tunnel', 'lan']);
export function accessMode() {
  const s = read();
  if (MODES.has(s.mode)) return s.mode;
  return s.relayEnabled === true ? 'relay' : 'lan';
}
export function setAccessMode(mode) {
  if (!MODES.has(mode)) throw new Error(`未知接入方式 | unknown access mode: ${mode}`);
  const s = read();
  s.mode = mode;
  // relayEnabled 是 0.3.x 的恢复开关，保持与 mode 同步，老版本回滚也不乱
  s.relayEnabled = mode === 'relay';
  write(s);
  return mode;
}

// ---- 外接隧道配置（只有 frp 一种） ----
// 形如 { tool: 'frp', binPath: '', config: { serverAddr, token, remotePort? } }
// 密钥（frp token）随 settings.json 0600 落盘，与 relayToken 同级保护。
// 0.4.x 及更早版本可能存过 cloudflared/natapp/custom 或 http/https 形态字段——
// 读取时一律收敛到 frp 表单字段，未知字段丢弃，serverPort 并入地址（缺端口时）。
const TOOL = 'frp';
const FRP_FIELDS = new Set(['serverAddr', 'serverPort', 'token', 'remotePort', 'tlsDisable', 'useEncryption']);
export function tunnelConfig() {
  const t = read().tunnel;
  const raw = t && typeof t === 'object' ? t : {};
  const cfgIn = raw.config && typeof raw.config === 'object' ? raw.config : {};
  const config = {};
  for (const [k, v] of Object.entries(cfgIn)) {
    if (FRP_FIELDS.has(k) && v !== null && v !== undefined && v !== '') config[k] = v;
  }
  return { tool: TOOL, binPath: typeof raw.binPath === 'string' ? raw.binPath : '', config };
}
export function setTunnelConfig({ binPath, config } = {}) {
  const cur = tunnelConfig();
  const s = read();
  const next = {
    tool: TOOL,
    binPath: binPath !== undefined ? String(binPath ?? '').trim() : cur.binPath,
    config: { ...cur.config, ...(config && typeof config === 'object' ? config : {}) },
  };
  // config 里显式传 null 表示删除该字段；非 frp 白名单字段一律拒收（防止旧客户端写入已废弃形态）
  for (const [k, v] of Object.entries(next.config)) {
    if (v === null || v === undefined || v === '' || !FRP_FIELDS.has(k)) delete next.config[k];
  }
  s.tunnel = next;
  write(s);
  return next;
}

// ---- 隧道注入端口（稳定回环口，外接隧道的转发目标） ----
export function tunnelInletPort() {
  const v = Number(read().tunnelInletPort);
  return Number.isInteger(v) && v >= 1 && v <= 65535 ? v : 0;
}
export function setTunnelInletPort(value) {
  const n = Number(value);
  const s = read();
  if (Number.isInteger(n) && n >= 1 && n <= 65535) s.tunnelInletPort = n; else delete s.tunnelInletPort;
  write(s);
  return tunnelInletPort();
}

// ---- 恢复出厂 ----
export function resetSettings() {
  try { rmSync(settingsPath(), { force: true }); return true; } catch { return false; }
}
