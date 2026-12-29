window.__ModuleLoader__.load({
  id: "dsh-relay",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client/settings.jsx
var settings_exports = {};
__export(settings_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(settings_exports);
var import_react = require("react");

// client/api.js
var RELAY_RPC_CHANNEL = "/dsh-relay";
var RELAY_ENDPOINTS = Object.freeze({
  status: "relay.status",
  peers: "relay.peers",
  relayStart: "relay.start",
  relayStop: "relay.stop",
  relaySetConfig: "relay.setConfig",
  lanSetEnabled: "lan.setEnabled",
  lanAuthSetEnabled: "lanAuth.setEnabled",
  lanSetOverride: "lan.setOverride",
  pinSetCustom: "pin.setCustom",
  relayReset: "relay.reset",
  relayEnroll: "relay.enroll",
  relayEnrollState: "relay.enrollState",
  relayEnrollCancel: "relay.enroll.cancel",
  tunnelStatus: "tunnel.status",
  tunnelDetect: "tunnel.detect",
  tunnelValidate: "tunnel.validate",
  tunnelInstall: "tunnel.installTool",
  tunnelSetConfig: "tunnel.setConfig",
  tunnelStart: "tunnel.start",
  tunnelStop: "tunnel.stop"
});
var MODES = ["relay", "tunnel", "lan"];
var TUNNEL_TOOLS = ["frp"];
var TUNNEL_PHASES = ["idle", "starting", "running", "backoff", "error"];
function redactStatus(s) {
  const ts = s?.tunnelState && typeof s.tunnelState === "object" ? s.tunnelState : {};
  const tcfg = s?.tunnelConfig && typeof s.tunnelConfig === "object" ? s.tunnelConfig : {};
  const rawPeers = Array.isArray(s?.peers) ? s.peers : [];
  return {
    proxyRunning: s?.proxyRunning === true,
    proxyPort: s?.proxyPort ?? null,
    dshPort: s?.dshPort ?? null,
    // 接入方式；老 host 无 mode 字段时按运行中的通道推断
    mode: MODES.includes(s?.mode) ? s.mode : s?.relayRunning === true ? "relay" : "lan",
    lanUrl: s?.lanUrl ?? null,
    lanQr: s?.lanQr ?? null,
    lanCandidates: Array.isArray(s?.lanCandidates) ? s.lanCandidates : [],
    lanIpOverride: s?.lanIpOverride ?? "",
    lanEnabled: s?.lanEnabled !== false,
    lanAuthEnabled: s?.lanAuthEnabled !== false,
    relayRunning: s?.relayRunning === true,
    relayUrl: s?.relayUrl ?? null,
    relayQr: s?.relayQr ?? null,
    relayState: s?.relayState ?? { phase: "idle" },
    relayConfig: {
      url: typeof s?.relayConfig?.url === "string" ? s.relayConfig.url : "",
      tokenSet: s?.relayConfig?.tokenSet === true,
      customCa: s?.relayConfig?.customCa === true
    },
    // ---- 外接隧道 ----
    tunnelInletPort: Number(s?.tunnelInletPort) > 0 ? Number(s.tunnelInletPort) : null,
    tunnelRunning: s?.tunnelRunning === true,
    tunnelUrl: s?.tunnelUrl ?? null,
    tunnelQr: s?.tunnelQr ?? null,
    tunnelState: {
      phase: TUNNEL_PHASES.includes(ts.phase) ? ts.phase : "idle",
      tool: typeof ts.tool === "string" ? ts.tool : "",
      detail: typeof ts.detail === "string" ? ts.detail : "",
      publicUrl: typeof ts.publicUrl === "string" ? ts.publicUrl : "",
      attempts: Number.isFinite(ts.attempts) ? ts.attempts : 0,
      nextRetryAt: Number.isFinite(ts.nextRetryAt) ? ts.nextRetryAt : null,
      pid: ts.pid ?? null,
      logs: Array.isArray(ts.logs) ? ts.logs : []
    },
    tunnelConfig: {
      tool: TUNNEL_TOOLS.includes(tcfg.tool) ? tcfg.tool : "frp",
      binPath: typeof tcfg.binPath === "string" ? tcfg.binPath : "",
      config: tcfg.config && typeof tcfg.config === "object" ? tcfg.config : {}
    },
    accessToken: s?.accessToken ?? null,
    lanToken: s?.lanToken ?? null,
    publicPinCustom: s?.publicPinCustom === true,
    lanPinCustom: s?.lanPinCustom === true,
    enroll: s?.enroll ?? { phase: "idle", detail: "" },
    peers: rawPeers.map((p) => ({
      id: typeof p?.id === "string" ? p.id : "",
      name: typeof p?.name === "string" ? p.name : "",
      hostname: typeof p?.hostname === "string" ? p.hostname : "",
      os: typeof p?.os === "string" ? p.os : "",
      online: p?.online === true
    })),
    self: typeof s?.self === "string" ? s.self : null
  };
}
function relayPeerDisplayName(peer) {
  if (!peer || typeof peer !== "object") return "";
  const name2 = typeof peer.name === "string" ? peer.name.trim() : "";
  if (name2) return name2;
  const hostname = typeof peer.hostname === "string" ? peer.hostname.trim() : "";
  if (hostname) return hostname;
  const id = typeof peer.id === "string" ? peer.id.trim() : "";
  return id;
}
function relayLocationEntries(status) {
  const self = typeof status?.self === "string" && status.self ? status.self : null;
  const peers = Array.isArray(status?.peers) ? status.peers : [];
  const currentPeer = self ? peers.find((p) => p?.id === self) ?? null : null;
  const current = {
    id: self,
    name: relayPeerDisplayName(currentPeer) || (self ?? ""),
    known: currentPeer !== null
  };
  const remotes = peers.filter((p) => p && p.id !== self).map((p) => {
    const online = p.online === true;
    return {
      id: typeof p.id === "string" ? p.id : "",
      name: relayPeerDisplayName(p),
      os: typeof p.os === "string" ? p.os : "",
      online,
      // 离线机器置灰不可选（离线时改道过去只会拿到一个连不上的页面）
      selectable: online
    };
  });
  return { self, current, remotes, hasRelay: self !== null };
}

// client/settings.jsx
var name = "dsh-relay";
var inject = ["connection", "slots", "locale"];
var zh = {
  localeTag: "zh",
  appTitle: "DSH Relay",
  appSub: "\u4ECE\u4EFB\u4F55\u7F51\u7EDC\u8BBF\u95EE\u8FD9\u53F0\u7535\u8111\u4E0A\u7684 DSH\uFF1A\u81EA\u5EFA\u670D\u52A1\u7AEF\uFF0C\u6216 frp \u96A7\u9053",
  stReady: "\u5DF2\u8FDE\u63A5\u670D\u52A1\u7AEF \xB7 \u5916\u7F51\u53EF\u8BBF\u95EE",
  stConnecting: "\u6B63\u5728\u8FDE\u63A5\u670D\u52A1\u7AEF\u2026",
  stReconnecting: "\u8FDE\u63A5\u4E2D\u65AD\uFF0C\u81EA\u52A8\u91CD\u8FDE\u4E2D",
  stIdle: "\u672A\u5F00\u542F",
  stError: "\u8FDE\u63A5\u9519\u8BEF",
  stRevoked: "\u5BC6\u94A5\u5DF2\u5931\u6548\uFF08\u670D\u52A1\u7AEF\u5DF2\u5220\u9664/\u66F4\u6362\u672C\u673A\u5BC6\u94A5\uFF09\uFF0C\u5DF2\u505C\u6B62\u81EA\u52A8\u91CD\u8FDE",
  openRelay: "\u5F00\u542F\u5916\u7F51\u8BBF\u95EE",
  stopRelay: "\u505C\u6B62",
  opening: "\u8FDE\u63A5\u4E2D\u2026",
  secAccess: "\u63A5\u5165\u65B9\u5F0F",
  secLan: "\u5C40\u57DF\u7F51\u76F4\u8FDE",
  modeRelay: "\u81EA\u5EFA\u670D\u52A1\u7AEF",
  modeRelayDesc: "\u81EA\u5DF1\u7684\u4E2D\u7EE7\u670D\u52A1\u7AEF\uFF1A\u591A\u53F0\u7535\u8111\u7EDF\u4E00\u7BA1\u7406\u3001\u51C6\u5165\u5BA1\u6279\u3001\u5BC6\u94A5\u8F6E\u6362",
  modeTunnel: "frp \u96A7\u9053",
  modeTunnelDesc: "\u590D\u7528\u5DF2\u6709\u7684 frp \u670D\u52A1\uFF0C\u65E0\u9700\u90E8\u7F72\u670D\u52A1\u7AEF",
  modeActive: "\u4F7F\u7528\u4E2D",
  lanSummaryOff: "\u5916\u7F51\u8BBF\u95EE\u672A\u5F00\u542F",
  lanSummaryRelay: "\u5916\u7F51\u7ECF\u4E2D\u7EE7\u670D\u52A1\u7AEF\u5F00\u653E",
  lanSummaryTunnel: "\u5916\u7F51\u7ECF\u5916\u63A5\u96A7\u9053\u5F00\u653E",
  stopAllWan: "\u505C\u6B62\u5916\u7F51\u8BBF\u95EE",
  tunnelTool: "\u96A7\u9053\u5DE5\u5177",
  tunnelSave: "\u4FDD\u5B58\u914D\u7F6E",
  tunnelStart: "\u542F\u52A8\u96A7\u9053",
  tunnelDownload: "\u4E0B\u8F7D",
  toolMissing: "\u672A\u627E\u5230",
  tunnelRunningHint: "\u96A7\u9053\u8FD0\u884C\u4E2D\uFF0C\u4FEE\u6539\u914D\u7F6E\u8BF7\u5148\u505C\u6B62",
  tunnelStateRunning: "\u96A7\u9053\u8FD0\u884C\u4E2D",
  tunnelStateStarting: "\u6B63\u5728\u542F\u52A8\u96A7\u9053\u2026",
  tunnelStateBackoff: "\u96A7\u9053\u8FDB\u7A0B\u5F02\u5E38\u9000\u51FA\uFF0C\u81EA\u52A8\u91CD\u542F\u4E2D",
  tunnelStateError: "\u96A7\u9053\u9519\u8BEF",
  tunnelStateIdle: "\u96A7\u9053\u672A\u542F\u52A8",
  fServerAddr: "frps \u670D\u52A1\u5668\u5730\u5740",
  fServerAddrPh: "frps.example.com:7000\uFF08\u7AEF\u53E3\u53EF\u7701\u7565\uFF0C\u9ED8\u8BA4 7000\uFF09",
  fToken: "\u9274\u6743 token",
  fRemotePort: "\u8FDC\u7A0B\u7AEF\u53E3\uFF08\u53EF\u9009\uFF09",
  fRemotePortPh: "\u7559\u7A7A = \u7531 frps \u968F\u673A\u5206\u914D\uFF0C\u81EA\u52A8\u53D1\u73B0",
  fBinPath: "frpc \u8DEF\u5F84\uFF08\u53EF\u7A7A = \u81EA\u52A8\u63A2\u6D4B\uFF09",
  vBtn: "\u9A8C\u8BC1\u8FDE\u63A5",
  vRunning: "\u6B63\u5728\u9A8C\u8BC1\uFF1A\u8FDE\u63A5 frps \u5E76\u6D4B\u8BD5\u767B\u5F55\u2026",
  vOkUrl: "\u9A8C\u8BC1\u901A\u8FC7\uFF0C\u516C\u7F51\u5730\u5740\u53EF\u7528",
  vOkNoUrl: "\u9A8C\u8BC1\u901A\u8FC7\uFF1Atoken \u6709\u6548\uFF0C\u5DF2\u6210\u529F\u767B\u5F55 frps",
  vFail: "\u9A8C\u8BC1\u5931\u8D25\uFF1A",
  vHint: "\u542F\u52A8\u524D\u4F1A\u5148\u81EA\u52A8\u9A8C\u8BC1\uFF1B\u9A8C\u8BC1\u4F1A\u771F\u5B9E\u8FDE\u63A5\u4E00\u6B21 frps \u5E76\u6D4B\u8BD5\u767B\u5F55",
  installBtn: "\u4E00\u952E\u4E0B\u8F7D frpc",
  installRunning: "\u6B63\u5728\u4E0B\u8F7D frpc\uFF08\u7EA6 15MB\uFF0C\u8DDF\u968F\u7CFB\u7EDF\u4EE3\u7406\uFF09\u2026",
  installOk: "\u2713 frpc \u5DF2\u88C5\u597D",
  installFail: "\u4E0B\u8F7D\u5931\u8D25\uFF1A",
  installHint: "\u8FD9\u53F0\u673A\u5668\u8FD8\u6CA1\u88C5 frpc\u3002\u70B9\u4E0B\u9762\u4E00\u952E\u4E0B\u8F7D\uFF08\u81EA\u52A8\u8DDF\u968F\u7CFB\u7EDF\u4EE3\u7406\uFF09\uFF0C\u6216\u624B\u52A8\u4E0B\u8F7D\u540E\u653E\u8FDB\u300C\u9AD8\u7EA7\u300D\u91CC\u7684\u8DEF\u5F84",
  warnPlainTcp: "\u624B\u673A\u5230 frps \u4E4B\u95F4\u4E3A\u660E\u6587 HTTP\uFF0C\u8BBF\u95EE\u5BC6\u7801\u4F1A\u7ECF\u8FC7\u8BE5\u94FE\u8DEF\uFF1Bfrps \u6709\u57DF\u540D\u548C\u8BC1\u4E66\u65F6\u5EFA\u8BAE\u5728 frps \u524D\u52A0\u4E00\u5C42 HTTPS \u53CD\u4EE3",
  advTunnel: "\u9AD8\u7EA7",
  advTunnelDesc: "\u672C\u673A\u56DE\u73AF\u7AEF\u53E3\u3002\u4EFB\u4F55\u96A7\u9053\u5DE5\u5177\u628A\u6D41\u91CF\u8F6C\u53D1\u5230\u8FD9\u91CC\u5373\u53EF\u63A5\u5165\uFF0C\u65E0\u9700\u63D2\u4EF6\u6258\u7BA1",
  cfgTitle: "\u8FDE\u63A5\u5230\u4F60\u7684\u670D\u52A1\u7AEF",
  cfgStep1: "\u2460 \u670D\u52A1\u7AEF\u5730\u5740",
  cfgStep2: "\u2461 \u670D\u52A1\u7AEF\u5BC6\u94A5\u4E32\uFF08\u5728\u670D\u52A1\u7AEF\u7BA1\u7406\u53F0\u751F\u6210/\u6279\u51C6\u63A5\u5165\u540E\u81EA\u52A8\u83B7\u5F97\uFF09",
  serverPlaceholder: "relay.example.com \u6216 192.0.2.4:8443",
  tokenPlaceholder: "RELAY_TOKEN \u7684\u503C",
  cfgSave: "\u4FDD\u5B58\u5E76\u8FDE\u63A5",
  cfgSaveOnly: "\u4FDD\u5B58",
  cfgEdit: "\u4FEE\u6539\u670D\u52A1\u7AEF",
  cfgCurrent: "\u5F53\u524D\u670D\u52A1\u7AEF",
  qrHintWan: "\u624B\u673A\u6D4F\u89C8\u5668\u6253\u5F00\u6B64\u5730\u5740\uFF08\u4EFB\u610F\u7F51\u7EDC\uFF09",
  qrHintPortal: "\u591A\u53F0\u7535\u8111\u5171\u7528\u6B64\u5165\u53E3\uFF1A\u626B\u54EA\u53F0\u7684\u7801\u8FDB\u54EA\u53F0\uFF1B\u6362\u673A\u5668\u65F6\u6253\u5F00\u300C\u5730\u5740 + /_/\u300D\u91CD\u65B0\u9009\u62E9\u3002",
  qrHintLan: "\u624B\u673A\u8FDE\u540C\u4E00 WiFi \u626B\u7801\u76F4\u8FBE",
  wanOffHint: "\u5F00\u542F\u540E\uFF0C\u624B\u673A\u5728\u4EFB\u610F\u7F51\u7EDC\u90FD\u80FD\u901A\u8FC7\u4F60\u7684\u4E2D\u7EE7\u670D\u52A1\u7AEF\u8BBF\u95EE\u8FD9\u91CC\u3002",
  pinTitle: "\u8BBF\u95EE\u5BC6\u7801",
  pinDesc: "8 \u4F4D\u5B57\u6BCD/\u6570\u5B57\uFF1B\u81EA\u5B9A\u4E49\u540E\u4E0D\u518D\u8F6E\u6362",
  lanPinDesc: "\u5C40\u57DF\u7F51\u5165\u53E3\u7684\u72EC\u7ACB\u5BC6\u7801",
  customize: "\u81EA\u5B9A\u4E49",
  reveal: "\u663E\u793A",
  hide: "\u9690\u85CF",
  lanSwitch: "\u5C40\u57DF\u7F51\u5165\u53E3",
  lanAuthSwitch: "\u5C40\u57DF\u7F51\u5BC6\u7801",
  lanOff: "\u5C40\u57DF\u7F51\u5165\u53E3\u5DF2\u5173\u95ED",
  serverStats: "\u670D\u52A1\u7AEF\u5B9E\u65F6\uFF1A{phone} \u53F0\u8BBE\u5907\u5728\u7EBF \xB7 \u96A7\u9053\u6C60\u7A7A\u95F2 {idle}",
  retryInfo: "\u7B2C {n} \u6B21\u91CD\u8BD5 \xB7 \u7EA6 {s} \u79D2\u540E\u81EA\u52A8\u91CD\u8BD5",
  adv: "\u9AD8\u7EA7",
  advAddress: "\u5C40\u57DF\u7F51\u5730\u5740",
  enrollTitle: "\u4E00\u952E\u63A5\u5165\uFF08\u63A8\u8350\uFF09",
  enrollCodeLabel: "\u9080\u8BF7\u7801\uFF08\u670D\u52A1\u7AEF\u5F00\u542F\u65F6\u5FC5\u586B\uFF09",
  enrollCodePh: "\u6CA1\u6709\u53EF\u7559\u7A7A",
  enrollBtn: "\u7533\u8BF7\u63A5\u5165",
  enrollPending: "\u7533\u8BF7\u5DF2\u63D0\u4EA4\uFF0C\u7B49\u5F85\u7BA1\u7406\u5458\u6279\u51C6",
  enrollFingerprint: "\u7533\u8BF7\u6307\u7EB9\uFF08\u8BF7\u4E0E\u7BA1\u7406\u5458\u6838\u5BF9\u5B8C\u6574 SHA-256\uFF09",
  caOnHost: "\u6B64\u5730\u5740\u548C\u4E13\u7528 CA \u7531\u672C\u673A\u914D\u7F6E\u7BA1\u7406\u3002",
  enrollHint: "\u7BA1\u7406\u5458\u5728\u670D\u52A1\u7AEF\u7BA1\u7406\u53F0\u6279\u51C6\u540E\u81EA\u52A8\u5B8C\u6210\u914D\u7F6E\uFF0C\u65E0\u9700\u590D\u5236\u5BC6\u94A5\u4E32",
  revokedHint: "\u5728\u4E0B\u65B9\u91CD\u65B0\u63D0\u4EA4\u63A5\u5165\u7533\u8BF7\uFF0C\u7BA1\u7406\u5458\u6279\u51C6\u540E\u5373\u6062\u590D\uFF0C\u65E0\u9700\u624B\u52A8\u586B\u5BC6\u94A5\u3002",
  enrollBack: "\u2190 \u8FD4\u56DE\u4E00\u952E\u63A5\u5165",
  manualToken: "\u624B\u52A8\u586B\u5199 Token\uFF08\u9AD8\u7EA7\uFF09",
  cancelEnroll: "\u53D6\u6D88\u7533\u8BF7",
  auto: "\u81EA\u52A8\u9009\u62E9",
  reset: "\u6062\u590D\u51FA\u5382",
  resetDesc: "\u6E05\u7A7A\u672C\u63D2\u4EF6\u5168\u90E8\u8BBE\u7F6E\u5E76\u91CD\u7F6E\u5BC6\u7801\uFF08\u4E0D\u5F71\u54CD DSH \u5176\u5B83\u6570\u636E\uFF09",
  resetTitle: "\u6062\u590D\u51FA\u5382\u8BBE\u7F6E\uFF1F",
  resetBody: "\u670D\u52A1\u7AEF\u5730\u5740\u3001Token\u3001\u5F00\u5173\u4E0E\u81EA\u5B9A\u4E49\u5BC6\u7801\u90FD\u4F1A\u88AB\u6E05\u7A7A\uFF0C\u5BC6\u7801\u91CD\u7F6E\u540E\u624B\u673A\u9700\u8981\u91CD\u65B0\u8F93\u5165\u3002",
  confirm: "\u786E\u8BA4",
  cancel: "\u53D6\u6D88",
  copy: "\u590D\u5236",
  errPrefix: "\u51FA\u9519\u4E86\uFF1A",
  // ---- P2：工作位置（切换整机） ----
  locationTitle: "\u5DE5\u4F5C\u4F4D\u7F6E",
  switchHint: "\u5207\u6362\u4F1A\u91CD\u65B0\u8F7D\u5165\u9875\u9762\u5E76\u65AD\u5F00\u5F53\u524D\u8FDE\u63A5\uFF0C\u672A\u53D1\u9001\u7684\u8349\u7A3F\u4F1A\u4E22\u5931",
  thisComputer: "\u6B64\u8BA1\u7B97\u673A",
  remoteHint: "\u8FDC\u7A0B",
  currentVia: "\u5F53\u524D\uFF1A{name}\uFF08\u4F60\u6B63\u5728\u901A\u8FC7\u4E2D\u7EE7\u8BBF\u95EE\u5B83\uFF09",
  originBadge: "\u4F60\u6B63\u5728\u8BBF\u95EE {name}\uFF08\u7ECF dsh-relay \u4E2D\u7EE7\uFF09",
  localDirect: "\u672C\u673A\u76F4\u8FDE\uFF08\u672A\u901A\u8FC7\u4E2D\u7EE7\uFF09",
  offlineBadge: "\u79BB\u7EBF"
};
var en = {
  localeTag: "en",
  appTitle: "DSH Relay",
  appSub: "Reach the DSH on this computer from anywhere \u2014 your own relay server, or a frp tunnel",
  stReady: "Connected \xB7 internet access active",
  stConnecting: "Connecting to relay server\u2026",
  stReconnecting: "Connection lost, reconnecting",
  stIdle: "Off",
  stError: "Connection error",
  stRevoked: "Token revoked by server \u2014 auto-retry stopped, please re-enroll",
  openRelay: "Enable internet access",
  stopRelay: "Stop",
  opening: "Connecting\u2026",
  secAccess: "Access mode",
  secLan: "LAN direct",
  modeRelay: "Relay server",
  modeRelayDesc: "Your own relay: multi-device management, approval join, key rotation",
  modeTunnel: "frp tunnel",
  modeTunnelDesc: "Reuse a frp server you already have \u2014 no server to deploy",
  modeActive: "Active",
  lanSummaryOff: "Internet access is off",
  lanSummaryRelay: "Internet access via relay server",
  lanSummaryTunnel: "Internet access via external tunnel",
  stopAllWan: "Stop internet access",
  tunnelTool: "Tunnel tool",
  tunnelSave: "Save settings",
  tunnelStart: "Start tunnel",
  tunnelDownload: "Download",
  toolMissing: "not found",
  tunnelRunningHint: "Tunnel is running \u2014 stop it before changing settings",
  tunnelStateRunning: "Tunnel running",
  tunnelStateStarting: "Starting tunnel\u2026",
  tunnelStateBackoff: "Tunnel exited, restarting",
  tunnelStateError: "Tunnel error",
  tunnelStateIdle: "Tunnel not running",
  fServerAddr: "frps server address",
  fServerAddrPh: "frps.example.com:7000 (port optional, defaults to 7000)",
  fToken: "Auth token",
  fRemotePort: "Remote port (optional)",
  fRemotePortPh: "empty = assigned by the frps, auto-discovered",
  fBinPath: "frpc path (empty = auto-detect)",
  vBtn: "Test connection",
  vRunning: "Testing: connecting to frps and logging in\u2026",
  vOkUrl: "OK \u2014 public URL is reachable",
  vOkNoUrl: "OK \u2014 token valid, logged in to frps",
  vFail: "Validation failed: ",
  vHint: "Starting validates automatically first; the test really connects to the frps and logs in once",
  installBtn: "Download frpc",
  installRunning: "Downloading frpc (~15 MB, follows system proxy)\u2026",
  installOk: "\u2713 frpc installed",
  installFail: "Download failed: ",
  installHint: "frpc is not installed on this machine. Download it in one click (follows the system proxy), or install it manually and set the path under Advanced.",
  warnPlainTcp: "Traffic between your phone and the frp server is plain HTTP \u2014 the access PIN travels over it. Prefer an HTTPS front end in front of frps when it has a domain and certificate.",
  advTunnel: "Advanced",
  advTunnelDesc: "Loopback port on this computer. Any tunnel tool can simply forward traffic here \u2014 no supervision needed",
  cfgTitle: "Connect to your relay server",
  cfgStep1: "\u2460 Server address",
  cfgStep2: "\u2461 Server secret (from admin console or auto-issued on approval)",
  serverPlaceholder: "relay.example.com or 192.0.2.4:8443",
  tokenPlaceholder: "value of RELAY_TOKEN",
  cfgSave: "Save & connect",
  cfgSaveOnly: "Save",
  cfgEdit: "Edit server",
  cfgCurrent: "Server",
  qrHintWan: "Open on your phone (any network)",
  qrHintPortal: 'Multiple machines share this entry: each QR opens its own machine. To switch later, open "<address>/_/" .',
  qrHintLan: "Same Wi-Fi: scan to open",
  wanOffHint: "Once enabled, your phone can reach this DSH through your relay server from anywhere.",
  pinTitle: "Access PIN",
  pinDesc: "8 letters/digits; fixed once customized",
  lanPinDesc: "Separate PIN for the LAN entry",
  customize: "Customize",
  reveal: "Show",
  hide: "Hide",
  lanSwitch: "LAN entry",
  lanAuthSwitch: "LAN PIN",
  lanOff: "LAN entry is disabled",
  serverStats: "Server live: {phone} device(s) online \xB7 pool idle {idle}",
  retryInfo: "retry #{n} in ~{s}s",
  adv: "Advanced",
  advAddress: "LAN address",
  enrollTitle: "One-click join (recommended)",
  enrollCodeLabel: "Invite code (if required by the server)",
  enrollCodePh: "leave empty if none",
  enrollBtn: "Request access",
  enrollPending: "Waiting for administrator approval",
  enrollFingerprint: "Request fingerprint (compare all 64 characters with the administrator)",
  caOnHost: "This address and dedicated CA are managed on this host.",
  enrollHint: "Approve it in the server admin console \u2014 no secret copy-paste needed",
  revokedHint: "Submit a new access request below; once approved by the admin, access is restored \u2014 no manual token needed.",
  enrollBack: "\u2190 Back to one-click join",
  manualToken: "Enter token manually (advanced)",
  cancelEnroll: "Cancel request",
  auto: "Auto",
  reset: "Factory reset",
  resetDesc: "Clears all plugin settings and resets PINs (DSH data untouched)",
  resetTitle: "Factory reset?",
  resetBody: "Server address, token, switches and custom PINs will be cleared; phones must sign in again.",
  confirm: "Confirm",
  cancel: "Cancel",
  copy: "Copy",
  errPrefix: "Error: ",
  // ---- P2: working location (whole-browser switch) ----
  locationTitle: "Working location",
  switchHint: "Switching reloads the page and disconnects the current connection; unsent drafts are lost.",
  thisComputer: "This computer",
  remoteHint: "Remote",
  currentVia: "Current: {name} (you are accessing it through the relay)",
  originBadge: "You are accessing {name} (via the dsh-relay relay)",
  localDirect: "Direct connection (not through the relay)",
  offlineBadge: "Offline"
};
var S = {
  wrap: { background: "var(--dsw-alias-bg-layer-1,#fff)", border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", borderRadius: 14, overflow: "hidden" },
  banner: (color) => ({ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", background: color, color: "#fff" }),
  dot: () => ({ width: 10, height: 10, borderRadius: "50%", background: "#fff", boxShadow: "0 0 0 3px rgba(255,255,255,.25)", flexShrink: 0 }),
  body: { padding: "14px 18px 18px" },
  sectionLabel: { fontSize: 11, fontWeight: 700, letterSpacing: 1, color: "var(--dsw-alias-label-tertiary,#8b93a1)", textTransform: "uppercase", margin: "18px 0 8px" },
  card: { border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", borderRadius: 10, padding: "12px 14px" },
  field: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)" },
  input: { font: "inherit", display: "block", width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 13, border: "1px solid var(--dsw-alias-border-l2,#d1d5db)", borderRadius: 8, outline: "none", marginTop: 4, background: "var(--dsw-alias-bg-layer-1,#fff)", color: "inherit" },
  primary: { font: "inherit", cursor: "pointer", border: "none", background: "var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))", color: "#fff", height: 34, padding: "0 18px", borderRadius: 8, fontSize: 13, fontWeight: 600 },
  mini: { font: "inherit", cursor: "pointer", border: "1px solid var(--dsw-alias-border-l2,#d1d5db)", background: "transparent", color: "inherit", height: 24, padding: "0 8px", borderRadius: 6, fontSize: 11 },
  danger: { color: "var(--dsw-alias-state-error-primary,#dc2626)" },
  url: { font: "600 15px ui-monospace,Menlo,monospace", wordBreak: "break-all", color: "var(--dsw-alias-label-primary,inherit)" },
  pin: { font: "16px ui-monospace,Menlo,monospace", letterSpacing: 3 },
  muted: { color: "var(--dsw-alias-label-tertiary,#8b93a1)", fontSize: 12, lineHeight: 1.5 },
  qr: { width: 132, height: 132, borderRadius: 8, display: "block" },
  grid2: { display: "grid", gridTemplateColumns: "132px 1fr", gap: 14, alignItems: "start" },
  warn: { color: "var(--dsw-alias-state-warn-primary,#b45309)", fontSize: 12 },
  err: { color: "var(--dsw-alias-state-error-primary,#dc2626)", fontSize: 12 },
  ok: { color: "var(--dsw-alias-state-success-primary,#16a34a)", fontSize: 12 },
  link: { color: "var(--dsw-alias-brand-primary,#4f6ef7)", textDecoration: "underline" }
};
var STATE_COLORS = { ready: "#16a34a", connecting: "#d97706", reconnecting: "#d97706", error: "#dc2626", "token-revoked": "#dc2626", idle: "#6b7280" };
var TUNNEL_STATE_COLORS = { running: "#16a34a", starting: "#d97706", backoff: "#d97706", error: "#dc2626", idle: "#6b7280" };
function MonitorIcon({ size = 14 }) {
  return (0, import_react.createElement)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 1.8,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false"
    },
    (0, import_react.createElement)("rect", { x: 2.5, y: 4, width: 19, height: 12.5, rx: 2 }),
    (0, import_react.createElement)("path", { d: "M8 20.5h8" }),
    (0, import_react.createElement)("path", { d: "M12 16.5v4" })
  );
}
var locationStore = {
  status: null,
  menuOpen: false,
  anchor: null,
  signature: "",
  version: 0,
  listeners: /* @__PURE__ */ new Set(),
  snapshot: { entries: null, menuOpen: false, anchor: null, version: 0 }
};
function publishLocation() {
  locationStore.version += 1;
  locationStore.snapshot = {
    entries: locationStore.status ? relayLocationEntries(locationStore.status) : null,
    menuOpen: locationStore.menuOpen,
    anchor: locationStore.anchor,
    version: locationStore.version
  };
  for (const fn of [...locationStore.listeners]) {
    try {
      fn();
    } catch {
    }
  }
}
function setLocationStatus(status) {
  locationStore.status = status ?? null;
  const entries = locationStore.status ? relayLocationEntries(locationStore.status) : null;
  const signature = entries ? JSON.stringify([entries.self, entries.current.name, entries.remotes.map((r) => [r.id, r.name, r.os, r.online])]) : "";
  if (signature === locationStore.signature) return;
  locationStore.signature = signature;
  publishLocation();
}
function setLocationMenu(open, anchor) {
  if (locationStore.menuOpen === open) return;
  locationStore.menuOpen = open;
  locationStore.anchor = anchor ?? null;
  publishLocation();
}
function subscribeLocation(fn) {
  locationStore.listeners.add(fn);
  return () => {
    locationStore.listeners.delete(fn);
  };
}
function getLocationSnapshot() {
  return locationStore.snapshot;
}
function useLocationEntries() {
  return (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot).entries;
}
function useLocationMenuOpen() {
  return (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot).menuOpen;
}
function composerHasDraft() {
  if (typeof document === "undefined") return false;
  const el = document.querySelector("[data-composer-input]");
  if (!el) return false;
  const text = (el.textContent ?? "").replace(/[\u200B\uFEFF]/g, "").trim();
  return text.length > 0;
}
function switchMachine(id, t) {
  if (!id) return;
  if (composerHasDraft()) {
    const ok = typeof window !== "undefined" && typeof window.confirm === "function" ? window.confirm(t("switchHint")) : false;
    if (!ok) return;
  }
  if (typeof window === "undefined") return;
  window.location.assign(`/_/?pick=${encodeURIComponent(id)}`);
}
var LOC = {
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 28,
    padding: "0 10px",
    borderRadius: 8,
    fontSize: 12,
    fontFamily: "inherit",
    cursor: "pointer",
    border: "1px solid var(--dsw-alias-border-l2,#d1d5db)",
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    color: "inherit"
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 24,
    padding: "0 8px",
    borderRadius: 6,
    fontSize: 11,
    whiteSpace: "nowrap",
    border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    color: "var(--dsw-alias-label-secondary,#6b7280)"
  },
  panel: {
    position: "fixed",
    zIndex: 10050,
    minWidth: 280,
    maxWidth: 360,
    background: "var(--dsw-alias-bg-layer-1,#fff)",
    border: "1px solid var(--dsw-alias-border-l2,#e5e7eb)",
    borderRadius: 12,
    padding: 10,
    boxShadow: "0 12px 32px rgba(0,0,0,.18)",
    fontSize: 13
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    textAlign: "left",
    padding: "7px 8px",
    borderRadius: 8,
    fontSize: 13,
    fontFamily: "inherit",
    background: "transparent",
    border: "none",
    color: "inherit",
    cursor: "pointer"
  },
  rowDisabled: { opacity: 0.45, cursor: "default" },
  hint: { fontSize: 11, lineHeight: 1.5, color: "var(--dsw-alias-label-tertiary,#8b93a1)" }
};
function RelayLocationChip({ t }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  if (!entries || !entries.hasRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: { display: "inline-flex", alignItems: "center" }, "data-dsh-relay-location": "" },
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        style: LOC.chip,
        "aria-haspopup": "menu",
        "aria-expanded": menuOpen,
        "data-open": menuOpen ? "" : void 0,
        title: t("currentVia", { name: name2 }),
        onClick: (e) => {
          const next = !menuOpen;
          setLocationMenu(next, next ? e.currentTarget ?? null : null);
        }
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)("span", { style: { fontWeight: 600 } }, name2)
    )
  );
}
function RelayLocationPanel({ t, useDocumentPortal }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  const Portal = typeof useDocumentPortal === "function" ? useDocumentPortal() : null;
  (0, import_react.useEffect)(() => {
    if (menuOpen && (!entries || !entries.hasRelay)) setLocationMenu(false);
  }, [menuOpen, entries]);
  (0, import_react.useEffect)(() => {
    if (!menuOpen || typeof document === "undefined") return void 0;
    const onDown = (e) => {
      const target = e.target;
      if (target && typeof target.closest === "function" && (target.closest("[data-dsh-relay-location-panel]") || target.closest("[data-dsh-relay-location]"))) return;
      setLocationMenu(false);
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [menuOpen]);
  if (!menuOpen || !entries || !entries.hasRelay) return null;
  const anchor = locationStore.anchor;
  let panelStyle = LOC.panel;
  if (anchor && typeof anchor.getBoundingClientRect === "function") {
    const r = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, (typeof window !== "undefined" ? window.innerWidth : 1024) - 300));
    const top = Math.max(8, r.bottom + 6);
    panelStyle = { ...LOC.panel, left: `${left}px`, top: `${top}px` };
  } else {
    panelStyle = { ...LOC.panel, right: 16, top: 56 };
  }
  const body = (0, import_react.createElement)(
    "div",
    {
      role: "menu",
      style: panelStyle,
      "data-dsh-relay-location-panel": "",
      onClick: (e) => e.stopPropagation()
    },
    // 第一段：当前机器
    (0, import_react.createElement)(
      "div",
      { style: { ...LOC.hint, padding: "2px 8px 8px" } },
      t("currentVia", { name: entries.current.name || entries.self || "" })
    ),
    // 第二段：此计算机（当前 relay 客户端自己）→ 高亮、无操作
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        role: "menuitem",
        disabled: true,
        style: LOC.row,
        "data-current": "",
        "data-dsh-relay-location-row": "this-computer"
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)("span", { style: { flex: 1, fontWeight: 600 } }, t("thisComputer")),
      (0, import_react.createElement)("span", { style: LOC.hint }, "\u25CF")
    ),
    // 第三段：其他机器
    entries.remotes.length ? (0, import_react.createElement)("div", { style: { height: 1, background: "var(--dsw-alias-border-l2,#e5e7eb)", margin: "6px 0" } }) : null,
    entries.remotes.map((peer) => (0, import_react.createElement)(
      "button",
      {
        type: "button",
        role: "menuitem",
        disabled: !peer.selectable,
        style: { ...LOC.row, ...peer.selectable ? {} : LOC.rowDisabled },
        "data-dsh-relay-location-row": peer.id,
        "data-online": peer.online ? "true" : "false",
        title: peer.os || void 0,
        onClick: () => {
          if (!peer.selectable) return;
          setLocationMenu(false);
          switchMachine(peer.id, t);
        }
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)(
        "span",
        { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
        `${t("remoteHint")} ${peer.name || peer.id}`
      ),
      peer.os ? (0, import_react.createElement)("span", { style: LOC.hint }, peer.os) : null,
      peer.online ? null : (0, import_react.createElement)("span", { style: LOC.hint }, t("offlineBadge"))
    )),
    // 底部：切换提示（诚实说明这是整机改道）
    (0, import_react.createElement)(
      "div",
      { style: { ...LOC.hint, padding: "8px 8px 2px", borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", marginTop: 6 } },
      t("switchHint")
    )
  );
  if (Portal) return (0, import_react.createElement)(Portal, null, body);
  return body;
}
function RelayOriginBadge({ t }) {
  const entries = useLocationEntries();
  if (!entries || !entries.hasRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: LOC.badge, title: t("originBadge", { name: name2 }), "data-dsh-relay-origin": "" },
    (0, import_react.createElement)(MonitorIcon, { size: 12 }),
    (0, import_react.createElement)("span", null, t("originBadge", { name: name2 }))
  );
}
function Switch(on, onClick) {
  return (0, import_react.createElement)(
    "button",
    { role: "switch", "aria-checked": !!on, onClick, style: { flexShrink: 0, width: 38, height: 20, borderRadius: 10, border: "none", padding: 0, position: "relative", cursor: "pointer", font: "inherit", background: on ? "var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))" : "var(--dsw-alias-border-l2,#d1d5db)" } },
    (0, import_react.createElement)("span", { style: { position: "absolute", top: 2, left: on ? 19 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff" } })
  );
}
function RelaySettingsTab({ rpcCall, t }) {
  const tf = (key, vars) => {
    let s = t(key);
    if (vars) for (const [k, v] of Object.entries(vars)) s = String(s).split(`{${k}}`).join(String(v));
    return s;
  };
  const localeEn = t("localeTag") === "en";
  const [st, setSt] = (0, import_react.useState)(null);
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [cfgEdit, setCfgEdit] = (0, import_react.useState)(null);
  const [pinEdit, setPinEdit] = (0, import_react.useState)(null);
  const [dialog, setDialog] = (0, import_react.useState)(null);
  const [error, setError] = (0, import_react.useState)(null);
  const [toast, setToast] = (0, import_react.useState)(null);
  const toastT = (0, import_react.useRef)(null);
  const showToast = (m) => {
    setToast(m);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(null), 2e3);
  };
  const call = async (ep, payload) => {
    const r = await rpcCall(ep, payload);
    if (!r?.ok) throw new Error(r?.error?.message ?? "RPC failed");
    return r.value;
  };
  const poll = async () => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.status, {})));
    } catch {
    }
    try {
      const d = await call(RELAY_ENDPOINTS.tunnelDetect, {});
      setTools(Array.isArray(d?.tools) ? d.tools : []);
    } catch {
    }
  };
  (0, import_react.useEffect)(() => {
    poll();
    const t2 = setInterval(poll, 3e3);
    return () => clearInterval(t2);
  }, []);
  const errText = (m) => {
    const s = String(m ?? "");
    const i = s.indexOf(" | ");
    return i < 0 ? s : (localeEn ? s.slice(i + 3) : s.slice(0, i)).trim();
  };
  const apply2 = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      setSt(redactStatus(await fn()));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const applyTunnel = async (fn) => {
    setBusy(true);
    setTunnelErr(null);
    try {
      setSt(redactStatus(await fn()));
    } catch (e) {
      setTunnelErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = (text) => {
    try {
      navigator.clipboard.writeText(text);
      showToast("\u2713");
    } catch {
    }
  };
  const mode = st?.mode ?? "lan";
  const [view, setView] = (0, import_react.useState)(null);
  const effView = view ?? (mode === "tunnel" ? "tunnel" : "relay");
  const rs = st?.relayState ?? {};
  const phase = rs.phase ?? "idle";
  const cfg = st?.relayConfig ?? { url: "", tokenSet: false };
  const ts = st?.tunnelState ?? { phase: "idle" };
  const wanOn = st?.relayRunning === true;
  const tunnelOn = st?.tunnelRunning === true;
  const wanConfigured = Boolean(cfg.url);
  const enroll = st?.enroll ?? { phase: "idle", detail: "" };
  let bannerText;
  let bannerColor;
  if (mode === "tunnel") {
    bannerText = (ts.phase === "running" ? t("tunnelStateRunning") : ts.phase === "starting" ? t("tunnelStateStarting") : ts.phase === "backoff" ? t("tunnelStateBackoff") : ts.phase === "error" ? t("tunnelStateError") : t("tunnelStateIdle")) + (ts.tool ? ` \xB7 ${ts.tool}` : "");
    bannerColor = TUNNEL_STATE_COLORS[ts.phase] ?? TUNNEL_STATE_COLORS.idle;
  } else if (mode === "relay") {
    bannerText = phase === "ready" ? t("stReady") : phase === "reconnecting" ? t("stReconnecting") : phase === "connecting" ? t("stConnecting") : phase === "token-revoked" ? t("stRevoked") : phase === "error" ? t("stError") : t("stIdle");
    bannerColor = STATE_COLORS[phase] ?? STATE_COLORS.idle;
  } else {
    bannerText = t("stIdle");
    bannerColor = STATE_COLORS.idle;
  }
  if (!wanOn && !tunnelOn && enroll.phase === "pending") {
    bannerText = t("enrollPending");
    bannerColor = STATE_COLORS.connecting;
  }
  const errOf = (m) => (0, import_react.createElement)("div", { style: S.err }, t("errPrefix") + errText(m));
  const savePin = async (which) => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.pinSetCustom, { which, value: pinEdit?.value ?? "" })));
      setPinEdit(null);
    } catch (e) {
      setPinEdit((c) => ({ ...c, err: e.message }));
    }
  };
  const [pinReveal, setPinReveal] = (0, import_react.useState)({});
  const [urlReveal, setUrlReveal] = (0, import_react.useState)(false);
  const maskableUrl = (url) => (0, import_react.createElement)("div", {
    style: { ...S.url, cursor: "pointer", userSelect: "none" },
    title: urlReveal ? t("hide") : t("reveal"),
    onClick: () => setUrlReveal((v) => !v)
  }, url ? urlReveal ? url : String(url).replace(/^(https?:\/\/).+$/i, "$1\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022") : "\u2014");
  const pinBlock = (which, value, custom, desc) => (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10 } },
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between" } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("pinTitle")),
      custom ? (0, import_react.createElement)("span", { style: S.muted }, "\u2713") : null
    ),
    (0, import_react.createElement)("div", { style: S.muted }, desc),
    pinEdit?.which === which ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 6, marginTop: 6, alignItems: "center" } },
      (0, import_react.createElement)("input", {
        style: { ...S.input, width: 120, marginTop: 0, textAlign: "center", letterSpacing: 3, fontSize: 15 },
        maxLength: 8,
        autoFocus: true,
        value: pinEdit.value ?? "",
        onChange: (e) => setPinEdit((c) => ({ ...c, value: e.target.value.replace(/[^a-zA-Z0-9]/g, "") })),
        onKeyDown: (e) => {
          if (e.key === "Enter") savePin(which);
          if (e.key === "Escape") setPinEdit(null);
        }
      }),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => savePin(which) }, "\u2713"),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setPinEdit(null) }, "\u2715"),
      pinEdit.err ? errOf(pinEdit.err) : null
    ) : (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 6 } },
      (0, import_react.createElement)(
        "span",
        { style: { ...S.pin, fontFamily: pinReveal[which] ? S.pin.fontFamily : "inherit", letterSpacing: pinReveal[which] ? S.pin.letterSpacing : 2 } },
        pinReveal[which] ? value ?? "\xB7\xB7\xB7\xB7\xB7\xB7\xB7\xB7" : "\xB7\xB7\xB7\xB7\xB7\xB7\xB7\xB7"
      ),
      (0, import_react.createElement)(
        "button",
        { style: S.mini, onClick: () => setPinReveal((c) => ({ ...c, [which]: !c[which] })) },
        pinReveal[which] ? t("hide") : t("reveal")
      ),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setPinEdit({ which, value: "" }) }, t("customize")),
      which === "lan" ? null : (0, import_react.createElement)("span", { style: S.muted }, t("pinDesc"))
    )
  );
  const saveCfg = async (andStart) => {
    try {
      setSt(redactStatus(await call(RELAY_ENDPOINTS.relaySetConfig, { url: cfgEdit?.url ?? "", token: cfgEdit?.token ?? "" })));
      setCfgEdit(null);
      if (andStart) setSt(redactStatus(await call(RELAY_ENDPOINTS.relayStart, { confirm: true })));
    } catch (e) {
      setCfgEdit((c) => ({ ...c, err: e.message }));
    }
  };
  const [enrollForm, setEnrollForm] = (0, import_react.useState)({ url: null, code: "" });
  const [manualMode, setManualMode] = (0, import_react.useState)(false);
  const enrollUrl = cfg.customCa ? cfg.url : enrollForm.url ?? cfg.url;
  const doEnroll = () => {
    if (!enrollUrl) return;
    setEnrollForm((form) => ({ ...form, code: "" }));
    void apply2(() => call(RELAY_ENDPOINTS.relayEnroll, { url: enrollUrl, code: enrollForm.code }));
  };
  const enrollActive = ["submitting", "pending", "approved"].includes(enroll.phase);
  const enrollStatusLine = enroll.phase === "idle" || !enroll.detail ? null : enroll.phase === "done" || enroll.phase === "approved" ? (0, import_react.createElement)("div", { style: { ...S.ok, marginTop: 8 } }, "\u2713 " + errText(enroll.detail)) : (0, import_react.createElement)(
    "div",
    { style: { marginTop: 8 } },
    (0, import_react.createElement)("div", { style: enrollActive ? S.warn : S.err }, errText(enroll.detail)),
    enroll.phase === "pending" && /^[a-f0-9]{64}$/.test(enroll.fingerprint) ? (0, import_react.createElement)(
      "div",
      { style: { marginTop: 8 } },
      (0, import_react.createElement)("div", { style: S.muted }, t("enrollFingerprint")),
      (0, import_react.createElement)("code", { style: { display: "block", overflowWrap: "anywhere", userSelect: "text", margin: "4px 0" } }, enroll.fingerprint),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(enroll.fingerprint) }, t("copy"))
    ) : null,
    enrollActive ? (0, import_react.createElement)("button", { style: { ...S.mini, marginTop: 6 }, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayEnrollCancel, {})) }, t("cancelEnroll")) : null
  );
  const enrollFormBlock = (0, import_react.createElement)(
    "div",
    null,
    (0, import_react.createElement)("div", { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t("enrollTitle")),
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", {
      style: S.input,
      placeholder: t("serverPlaceholder"),
      value: enrollUrl,
      readOnly: cfg.customCa || enrollActive,
      autoFocus: !cfg.customCa,
      onChange: (e) => setEnrollForm((c) => ({ ...c, url: e.target.value.trim() }))
    }),
    cfg.customCa ? (0, import_react.createElement)("div", { style: S.muted }, t("caOnHost")) : null,
    !enrollActive ? (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 8 } }, t("enrollCodeLabel")) : null,
    !enrollActive ? (0, import_react.createElement)("input", {
      style: S.input,
      type: "password",
      autoComplete: "off",
      placeholder: t("enrollCodePh"),
      value: enrollForm.code,
      onChange: (e) => setEnrollForm((c) => ({ ...c, code: e.target.value.trim() }))
    }) : null,
    !enrollActive ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" } },
      (0, import_react.createElement)("button", { style: S.primary, disabled: busy || !enrollUrl || enrollActive, onClick: doEnroll }, t("enrollBtn")),
      (0, import_react.createElement)("span", { style: S.muted }, t("enrollHint"))
    ) : null,
    enrollStatusLine
  );
  const wanCfgForm = (0, import_react.createElement)(
    "div",
    null,
    (0, import_react.createElement)("div", { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, t("cfgTitle")),
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", {
      style: S.input,
      placeholder: t("serverPlaceholder"),
      value: cfgEdit?.url ?? "",
      readOnly: cfg.customCa,
      autoFocus: true,
      onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() }))
    }),
    (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 10 } }, t("cfgStep2")),
    (0, import_react.createElement)("input", {
      style: { ...S.input, fontFamily: "ui-monospace,Menlo,monospace" },
      type: "password",
      placeholder: t("tokenPlaceholder"),
      value: cfgEdit?.token ?? "",
      onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() }))
    }),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 12 } },
      (0, import_react.createElement)("button", { style: S.primary, disabled: busy, onClick: () => saveCfg(true) }, busy ? t("opening") : t("cfgSave"))
    )
  );
  const wanHead = (0, import_react.createElement)(
    "div",
    { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 } },
    (0, import_react.createElement)(
      "div",
      null,
      (0, import_react.createElement)("div", { style: { ...S.field, fontWeight: 600 } }, t("cfgCurrent")),
      maskableUrl(cfg.url)
    ),
    (0, import_react.createElement)("button", { style: S.mini, onClick: () => setCfgEdit({ url: cfg.url ?? "", token: "", err: null }) }, t("cfgEdit"))
  );
  const wanEditForm = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
    (0, import_react.createElement)("div", { style: S.field }, t("cfgStep1")),
    (0, import_react.createElement)("input", { style: S.input, value: cfgEdit?.url ?? "", readOnly: cfg.customCa, onChange: (e) => setCfgEdit((c) => ({ ...c, url: e.target.value.trim() })) }),
    (0, import_react.createElement)("div", { style: { ...S.field, marginTop: 8 } }, t("cfgStep2")),
    (0, import_react.createElement)("input", { style: { ...S.input, fontFamily: "ui-monospace,Menlo,monospace" }, type: "password", placeholder: cfg.tokenSet ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : t("tokenPlaceholder"), value: cfgEdit?.token ?? "", onChange: (e) => setCfgEdit((c) => ({ ...c, token: e.target.value.trim() })) }),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center" } },
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => saveCfg(false) }, t("cfgSaveOnly")),
      (0, import_react.createElement)("button", { style: S.mini, onClick: () => setCfgEdit(null) }, t("cancel")),
      cfgEdit?.err ? errOf(cfgEdit.err) : null
    )
  );
  const wanStart = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 12 } },
    (0, import_react.createElement)("div", { style: S.muted }, t("wanOffHint")),
    (0, import_react.createElement)("button", { style: { ...S.primary, marginTop: 8 }, disabled: busy, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayStart, { confirm: true })) }, busy ? t("opening") : t("openRelay"))
  );
  let wanQr = null;
  if (wanOn && st?.relayUrl) {
    wanQr = (0, import_react.createElement)(
      "div",
      { style: { ...S.grid2, marginTop: 12 } },
      (0, import_react.createElement)("img", { src: st.relayQr, alt: "QR", style: S.qr }),
      (0, import_react.createElement)(
        "div",
        null,
        maskableUrl(st.relayUrl),
        (0, import_react.createElement)("div", { style: { ...S.muted, margin: "4px 0 10px" } }, t("qrHintWan")),
        rs.server?.portal ? (0, import_react.createElement)("div", { style: { ...S.muted, marginBottom: 10 } }, t("qrHintPortal")) : null,
        (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(st.relayUrl) }, t("copy")),
        rs.server?.phone !== void 0 ? (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: 10 } }, tf("serverStats", { phone: rs.server.phone, idle: rs.server.idle ?? "\u2014" })) : null,
        pinBlock("public", st.accessToken, st.publicPinCustom, t("pinDesc"))
      )
    );
  }
  const toggleManual = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10 } },
    (0, import_react.createElement)(
      "button",
      { style: S.mini, onClick: () => setManualMode((m) => !m) },
      manualMode ? t("enrollBack") : t("manualToken")
    )
  );
  const manualEntry = manualMode || wanConfigured && cfg.tokenSet || cfgEdit ? (0, import_react.createElement)(
    "div",
    { style: { marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
    wanConfigured && (manualMode || cfg.tokenSet) && !cfgEdit ? wanHead : null,
    cfgEdit ? wanEditForm : null,
    manualMode && !wanConfigured && !cfgEdit ? wanCfgForm : null
  ) : null;
  const revokedBanner = phase === "token-revoked" && !wanOn ? (0, import_react.createElement)(
    "div",
    { style: { ...S.err, marginTop: 8, lineHeight: 1.6 } },
    (0, import_react.createElement)("div", null, t("stRevoked")),
    (0, import_react.createElement)("div", { style: { marginTop: 6 } }, t("revokedHint"))
  ) : null;
  const wanBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    revokedBanner,
    !wanOn ? (0, import_react.createElement)("div", null, enrollFormBlock, !enrollActive ? toggleManual : null, !enrollActive ? manualEntry : null) : wanHead,
    wanOn && cfgEdit ? wanEditForm : null,
    !wanOn && wanConfigured && cfg.tokenSet && !enrollActive ? wanStart : null,
    wanOn ? wanQr : null
  );
  const [tools, setTools] = (0, import_react.useState)([]);
  const [tunnelErr, setTunnelErr] = (0, import_react.useState)(null);
  const [tform, setTform] = (0, import_react.useState)(null);
  const tformInit = (0, import_react.useRef)(false);
  (0, import_react.useEffect)(() => {
    if (!st || tformInit.current) return;
    tformInit.current = true;
    const tc = st.tunnelConfig ?? { binPath: "", config: {} };
    setTform({ binPath: tc.binPath ?? "", cfg: { ...tc.config ?? {} } });
  }, [st]);
  const frpTool = Array.isArray(tools) ? tools.find((x) => x.id === "frp") ?? null : null;
  const setTcfg = (key, value) => setTform((c) => ({ ...c, cfg: { ...c.cfg, [key]: value } }));
  const field = (label, key, opts = {}) => (0, import_react.createElement)(
    "div",
    { style: { marginTop: 8 } },
    (0, import_react.createElement)("div", { style: S.field }, label),
    (0, import_react.createElement)("input", {
      style: S.input,
      type: opts.type ?? "text",
      placeholder: opts.ph ?? "",
      value: tform?.cfg?.[key] ?? "",
      onChange: (e) => setTcfg(key, e.target.value)
    })
  );
  const frpForm = (0, import_react.createElement)(
    "div",
    null,
    field(t("fServerAddr"), "serverAddr", { ph: t("fServerAddrPh") }),
    field(t("fToken"), "token", { type: "password", ph: t("tokenPlaceholder") }),
    field(t("fRemotePort"), "remotePort", { ph: t("fRemotePortPh") })
  );
  const tunnelSavePayload = () => {
    const out = {};
    for (const [k, v] of Object.entries(tform?.cfg ?? {})) out[k] = v === "" || v == null ? null : v;
    return { binPath: String(tform?.binPath ?? "").trim(), config: out };
  };
  const saveTunnelCfg = async () => call(RELAY_ENDPOINTS.tunnelSetConfig, tunnelSavePayload());
  const [vState, setVState] = (0, import_react.useState)({ running: false, ok: null, detail: "", url: "" });
  const runValidation = async () => {
    setVState({ running: true, ok: null, detail: "", url: "" });
    try {
      await saveTunnelCfg();
      const r = await call(RELAY_ENDPOINTS.tunnelValidate, {});
      setVState({ running: false, ok: r.ok === true, detail: r.detail ?? "", url: r.url ?? "" });
      return r.ok === true;
    } catch (e) {
      setVState({ running: false, ok: false, detail: e.message, url: "" });
      return false;
    }
  };
  const startTunnelFlow = async () => {
    const okToStart = await runValidation();
    if (!okToStart) return null;
    return call(RELAY_ENDPOINTS.tunnelStart, { confirm: true });
  };
  const vLine = vState.running ? (0, import_react.createElement)("div", { style: { ...S.warn, marginTop: 10 } }, t("vRunning")) : vState.ok === true ? (0, import_react.createElement)("div", { style: { ...S.ok, marginTop: 10 } }, "\u2713 " + (vState.url ? `${t("vOkUrl")}\uFF1A${vState.url}` : t("vOkNoUrl"))) : vState.ok === false ? (0, import_react.createElement)("div", { style: { ...S.err, marginTop: 10 } }, t("vFail") + errText(vState.detail)) : (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: 10 } }, t("vHint"));
  const [iState, setIState] = (0, import_react.useState)({ running: false, ok: null, detail: "" });
  const installFlow = async () => {
    setIState({ running: true, ok: null, detail: "" });
    try {
      const r = await call(RELAY_ENDPOINTS.tunnelInstall, {});
      setIState({ running: false, ok: true, detail: r.binPath ?? "" });
      setVState({ running: false, ok: null, detail: "", url: "" });
      await runValidation();
    } catch (e) {
      setIState({ running: false, ok: false, detail: e.message });
    }
  };
  const binMissing = frpTool && frpTool.available === false || iState.running || iState.ok !== null || vState.ok === false && /frpc|not found|未找到/i.test(vState.detail);
  const binBlock = binMissing ? (0, import_react.createElement)(
    "div",
    { style: { marginTop: 10, padding: "10px 12px", border: "1px dashed var(--dsw-alias-border-l2,#d1d5db)", borderRadius: 8 } },
    (0, import_react.createElement)("div", { style: S.muted }, t("installHint")),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" } },
      (0, import_react.createElement)(
        "button",
        { style: { ...S.mini, fontWeight: 700 }, disabled: busy || iState.running, onClick: () => applyTunnel(installFlow) },
        iState.running ? t("installRunning") : t("installBtn")
      ),
      (0, import_react.createElement)("a", { href: "https://gofrp.org/zh-cn/docs/download/", target: "_blank", rel: "noreferrer", style: S.link }, t("tunnelDownload"))
    ),
    iState.ok === true ? (0, import_react.createElement)("div", { style: { ...S.ok, marginTop: 8 } }, t("installOk")) : null,
    iState.ok === false ? (0, import_react.createElement)("div", { style: { ...S.err, marginTop: 8 } }, t("installFail") + errText(iState.detail)) : null
  ) : null;
  const tunnelStatusLine = (0, import_react.createElement)(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 12 } },
    (0, import_react.createElement)("span", { style: { width: 8, height: 8, borderRadius: "50%", background: TUNNEL_STATE_COLORS[ts.phase] ?? TUNNEL_STATE_COLORS.idle, flexShrink: 0 } }),
    (0, import_react.createElement)(
      "span",
      { style: { fontSize: 12, color: "var(--dsw-alias-label-secondary,#6b7280)" } },
      (ts.phase === "running" ? t("tunnelStateRunning") : ts.phase === "starting" ? t("tunnelStateStarting") : ts.phase === "backoff" ? t("tunnelStateBackoff") : ts.phase === "error" ? t("tunnelStateError") : t("tunnelStateIdle")) + (ts.detail ? ` \xB7 ${errText(ts.detail)}` : "")
    )
  );
  const [tAdvOpen, setTAdvOpen] = (0, import_react.useState)(false);
  const inletText = `127.0.0.1:${st?.tunnelInletPort ?? ""}`;
  const tunnelAdv = (0, import_react.createElement)(
    "div",
    { style: { marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
    (0, import_react.createElement)("button", { style: S.mini, onClick: () => setTAdvOpen((v) => !v) }, (tAdvOpen ? "\u25BE " : "\u25B8 ") + t("advTunnel")),
    tAdvOpen ? (0, import_react.createElement)(
      "div",
      { style: { marginTop: 8 } },
      (0, import_react.createElement)("div", { style: S.field }, t("fBinPath")),
      (0, import_react.createElement)("input", {
        style: { ...S.input, fontFamily: "ui-monospace,Menlo,monospace" },
        placeholder: "/usr/local/bin/frpc",
        value: tform?.binPath ?? "",
        onChange: (e) => setTform((c) => ({ ...c, binPath: e.target.value.trim() }))
      }),
      (0, import_react.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 8 } },
        (0, import_react.createElement)("span", { style: { ...S.url, fontSize: 13 } }, st?.tunnelInletPort ? inletText : "\u2014"),
        st?.tunnelInletPort ? (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(inletText) }, t("copy")) : null
      ),
      (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: 6 } }, t("advTunnelDesc"))
    ) : null
  );
  const tunnelRunning = tunnelOn || ["starting", "backoff"].includes(ts.phase);
  const tunnelBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    // 状态区：URL + 二维码 + 状态行 + 停止（运行/启动中/退避/报错时展示）
    ts.phase !== "idle" || tunnelOn ? (0, import_react.createElement)(
      "div",
      null,
      st?.tunnelUrl ? (0, import_react.createElement)(
        "div",
        { style: { ...S.grid2, marginTop: 4 } },
        (0, import_react.createElement)("img", { src: st.tunnelQr, alt: "QR", style: S.qr }),
        (0, import_react.createElement)(
          "div",
          null,
          maskableUrl(st.tunnelUrl),
          (0, import_react.createElement)("div", { style: { ...S.muted, margin: "4px 0 10px" } }, t("qrHintWan")),
          (0, import_react.createElement)("button", { style: S.mini, onClick: () => copy(st.tunnelUrl) }, t("copy")),
          (0, import_react.createElement)("div", { style: { ...S.warn, marginTop: 8 } }, "\u26A0 " + t("warnPlainTcp")),
          pinBlock("public", st.accessToken, st.publicPinCustom, t("pinDesc"))
        )
      ) : null,
      tunnelStatusLine,
      ts.phase === "backoff" && ts.attempts ? (0, import_react.createElement)("div", { style: { ...S.warn, marginTop: 6 } }, tf("retryInfo", { n: ts.attempts, s: ts.nextRetryAt ? Math.max(0, Math.ceil((ts.nextRetryAt - Date.now()) / 1e3)) : "\u2014" })) : null,
      (0, import_react.createElement)(
        "div",
        { style: { display: "flex", gap: 8, marginTop: 10, alignItems: "center" } },
        (0, import_react.createElement)("button", { style: { ...S.mini, ...S.danger }, disabled: busy, onClick: () => applyTunnel(() => call(RELAY_ENDPOINTS.tunnelStop, {})) }, t("stopRelay")),
        tunnelRunning ? (0, import_react.createElement)("span", { style: S.muted }, t("tunnelRunningHint")) : null
      ),
      tunnelErr ? errOf(tunnelErr) : null
    ) : null,
    // 配置区：未运行（或报错待修）时展示
    !tunnelRunning ? (0, import_react.createElement)(
      "div",
      { style: ts.phase !== "idle" || tunnelOn ? { marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } : null },
      tform ? (0, import_react.createElement)(
        "div",
        null,
        binBlock,
        frpForm,
        vLine,
        (0, import_react.createElement)(
          "div",
          { style: { display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" } },
          (0, import_react.createElement)("button", { style: S.mini, disabled: busy || vState.running, onClick: () => applyTunnel(runValidation) }, t("vBtn")),
          (0, import_react.createElement)("button", { style: S.primary, disabled: busy || vState.running, onClick: () => applyTunnel(startTunnelFlow) }, busy || vState.running ? t("opening") : t("tunnelStart"))
        ),
        tunnelAdv
      ) : null
    ) : null
  );
  const wanActiveMode = mode === "relay" && wanOn ? "relay" : mode === "tunnel" && tunnelOn ? "tunnel" : null;
  const lanSummaryRow = (0, import_react.createElement)(
    "div",
    { style: { ...S.card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8, padding: "9px 14px" } },
    (0, import_react.createElement)(
      "span",
      { style: S.muted },
      wanActiveMode === "relay" ? t("lanSummaryRelay") : wanActiveMode === "tunnel" ? t("lanSummaryTunnel") : t("lanSummaryOff")
    ),
    wanActiveMode ? (0, import_react.createElement)("button", {
      style: { ...S.mini, ...S.danger },
      disabled: busy,
      onClick: () => apply2(async () => {
        await call(RELAY_ENDPOINTS.relayStop, {});
        return call(RELAY_ENDPOINTS.tunnelStop, {});
      })
    }, t("stopAllWan")) : null
  );
  const modeCard = (id, title, desc) => (0, import_react.createElement)(
    "div",
    {
      role: "button",
      tabIndex: 0,
      onClick: () => setView(id),
      onKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") setView(id);
      },
      style: { ...S.card, cursor: "pointer", ...mode === id ? { borderLeft: "3px solid var(--dsw-alias-brand-primary,#4f6ef7)", background: "var(--dsw-alias-bg-layer-2,rgba(79,110,247,.06))" } : {} }
    },
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 700, fontSize: 13 } }, title),
      wanActiveMode === id ? (0, import_react.createElement)("span", { style: { fontSize: 11, fontWeight: 700, color: "var(--dsw-alias-brand-primary,#4f6ef7)", whiteSpace: "nowrap" } }, `\u25CF ${t("modeActive")}`) : null
    ),
    (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: 4 } }, desc)
  );
  const lanBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    st?.lanEnabled === false ? (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
      (0, import_react.createElement)("span", { style: S.muted }, t("lanOff")),
      Switch(false, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: true })))
    ) : (0, import_react.createElement)(
      "div",
      null,
      (0, import_react.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
        (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("lanSwitch")),
        Switch(true, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: false })))
      ),
      st?.lanUrl ? (0, import_react.createElement)(
        "div",
        { style: { ...S.grid2, marginTop: 10 } },
        (0, import_react.createElement)("img", { src: st.lanQr, alt: "QR", style: S.qr }),
        (0, import_react.createElement)(
          "div",
          null,
          (0, import_react.createElement)("div", { style: { ...S.url, fontSize: 13 } }, st.lanUrl),
          (0, import_react.createElement)("div", { style: { ...S.muted, margin: "4px 0 8px" } }, t("qrHintLan")),
          (0, import_react.createElement)(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 8 } },
            (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("lanAuthSwitch")),
            Switch(st.lanAuthEnabled !== false, () => apply2(() => call(RELAY_ENDPOINTS.lanAuthSetEnabled, { on: st?.lanAuthEnabled === false })))
          ),
          st.lanAuthEnabled !== false ? pinBlock("lan", st.lanToken, st.lanPinCustom, t("lanPinDesc")) : null
        )
      ) : (0, import_react.createElement)("div", { style: S.muted }, "\u2026")
    )
  );
  const advBlock = (0, import_react.createElement)(
    "div",
    { style: S.card },
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("advAddress")),
      (0, import_react.createElement)(
        "select",
        { value: st?.lanIpOverride ?? "", style: { ...S.input, width: "auto", marginTop: 0 }, onChange: (e) => apply2(() => call(RELAY_ENDPOINTS.lanSetOverride, { ip: e.target.value })) },
        (0, import_react.createElement)("option", { value: "" }, t("auto")),
        (st?.lanCandidates ?? []).map((ip) => (0, import_react.createElement)("option", { key: ip, value: ip }, ip))
      )
    ),
    (0, import_react.createElement)(
      "div",
      { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)" } },
      (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600, ...S.danger } }, t("reset")),
      (0, import_react.createElement)("button", { style: { ...S.mini, ...S.danger }, onClick: () => setDialog("reset") }, t("reset"))
    ),
    (0, import_react.createElement)("div", { style: S.muted }, t("resetDesc"))
  );
  const bannerStop = mode === "relay" && wanOn ? (0, import_react.createElement)("button", { style: { ...S.mini, borderColor: "rgba(255,255,255,.5)", color: "#fff", height: 28, fontSize: 12 }, onClick: () => apply2(() => call(RELAY_ENDPOINTS.relayStop, {})) }, t("stopRelay")) : mode === "tunnel" && (tunnelOn || ["starting", "backoff", "error"].includes(ts.phase)) ? (0, import_react.createElement)("button", { style: { ...S.mini, borderColor: "rgba(255,255,255,.5)", color: "#fff", height: 28, fontSize: 12 }, onClick: () => applyTunnel(() => call(RELAY_ENDPOINTS.tunnelStop, {})) }, t("stopRelay")) : null;
  return (0, import_react.createElement)(
    "div",
    { style: S.wrap },
    (0, import_react.createElement)(
      "div",
      { style: S.banner(bannerColor) },
      (0, import_react.createElement)("span", { style: S.dot() }),
      (0, import_react.createElement)(
        "div",
        { style: { flex: 1 } },
        (0, import_react.createElement)("div", { style: { fontWeight: 700, fontSize: 15 } }, t("appTitle")),
        (0, import_react.createElement)("div", { style: { fontSize: 12, opacity: 0.9 } }, bannerText)
      ),
      bannerStop
    ),
    (0, import_react.createElement)(
      "div",
      { style: S.body },
      (0, import_react.createElement)("div", { style: { ...S.muted, marginTop: -6, marginBottom: 4 } }, t("appSub")),
      mode === "relay" && phase === "reconnecting" && rs.attempts ? (0, import_react.createElement)("div", { style: { ...S.warn, marginBottom: 6 } }, tf("retryInfo", { n: rs.attempts, s: rs.nextRetryAt ? Math.max(0, Math.ceil((rs.nextRetryAt - Date.now()) / 1e3)) : "\u2014" })) : null,
      mode === "tunnel" && ts.phase === "backoff" && ts.attempts ? (0, import_react.createElement)("div", { style: { ...S.warn, marginBottom: 6 } }, tf("retryInfo", { n: ts.attempts, s: ts.nextRetryAt ? Math.max(0, Math.ceil((ts.nextRetryAt - Date.now()) / 1e3)) : "\u2014" })) : null,
      error ? (0, import_react.createElement)("div", { style: { ...S.err, marginBottom: 6 } }, t("errPrefix") + errText(error)) : null,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("secAccess")),
      (0, import_react.createElement)(
        "div",
        { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 } },
        modeCard("relay", t("modeRelay"), t("modeRelayDesc")),
        modeCard("tunnel", t("modeTunnel"), t("modeTunnelDesc"))
      ),
      wanActiveMode || !enrollActive ? (0, import_react.createElement)("div", { style: { marginTop: 8 } }, lanSummaryRow) : null,
      (0, import_react.createElement)("div", { style: { marginTop: 8 } }, effView === "relay" ? wanBlock : tunnelBlock),
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("secLan")),
      lanBlock,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("adv")),
      advBlock
    ),
    dialog === "reset" ? (0, import_react.createElement)(
      "div",
      { style: { position: "fixed", inset: 0, zIndex: 1e4, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 } },
      (0, import_react.createElement)(
        "div",
        { style: { background: "var(--dsw-alias-bg-layer-1,#fff)", borderRadius: 12, maxWidth: 400, width: "100%", padding: "20px 22px" } },
        (0, import_react.createElement)("div", { style: { fontWeight: 700, fontSize: 15, marginBottom: 8 } }, t("resetTitle")),
        (0, import_react.createElement)("div", { style: { fontSize: 13, lineHeight: 1.6, color: "var(--dsw-alias-label-secondary,#6b7280)" } }, t("resetBody")),
        (0, import_react.createElement)(
          "div",
          { style: { display: "flex", gap: 8, marginTop: 16 } },
          (0, import_react.createElement)("button", { style: { ...S.mini, flex: 1, height: 34, fontSize: 13 }, onClick: () => setDialog(null) }, t("cancel")),
          (0, import_react.createElement)("button", { style: { ...S.primary, flex: 1, background: "var(--dsw-alias-state-error-primary,#dc2626)" }, onClick: async () => {
            setDialog(null);
            try {
              setSt(redactStatus(await call(RELAY_ENDPOINTS.relayReset, { confirm: true })));
              setCfgEdit(null);
              showToast("\u2713");
            } catch (e) {
              setError(e.message);
            }
          } }, t("confirm"))
        )
      )
    ) : null,
    toast ? (0, import_react.createElement)("div", { style: { position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", zIndex: 10001, background: "rgba(17,24,39,.92)", color: "#fff", borderRadius: 8, padding: "8px 14px", fontSize: 13 } }, toast) : null
  );
}
function apply(ctx) {
  const rpcCall = (endpoint, payload, signal) => ctx.connection.rpc.call(RELAY_RPC_CHANNEL, endpoint, payload, signal);
  let t = (key) => zh[key] ?? key;
  try {
    if (typeof ctx.locale?.register === "function" && typeof ctx.locale?.bind === "function") {
      ctx.effect(() => ctx.locale.register("dsh-relay", { zh, en }), "dsh-relay: locale dictionaries");
      const bound = ctx.locale.bind("dsh-relay");
      if (typeof bound === "function") t = bound;
    }
  } catch {
  }
  ctx.slots.inject("settings.section", () => ctx.slots.register(
    { name: "settings.section", id: "dsh-relay", order: 2, label: () => t("appTitle"), inject: () => ({ rpcCall, t }) },
    RelaySettingsTab
  ));
  const pollLocation = async () => {
    try {
      const r = await rpcCall(RELAY_ENDPOINTS.status, {});
      if (r?.ok) setLocationStatus(redactStatus(r.value));
    } catch {
    }
  };
  ctx.effect(() => {
    void pollLocation();
    const timer = setInterval(pollLocation, 3e3);
    return () => clearInterval(timer);
  }, "dsh-relay: location polling");
  try {
    ctx.slots.inject("conversation.hero.options", () => ctx.slots.register(
      { name: "conversation.hero.options", id: "dsh-relay.location", order: 100, label: () => t("locationTitle"), locale: "dsh-relay" },
      RelayLocationChip
    ));
  } catch {
  }
  try {
    ctx.slots.inject("shell.overlay", () => ctx.slots.register(
      { name: "shell.overlay", id: "dsh-relay.location-panel", order: 100, locale: "dsh-relay" },
      RelayLocationPanel
    ));
  } catch {
  }
  const originMount = { done: false };
  const registerOrigin = (slotName, extra) => {
    if (originMount.done) return void 0;
    try {
      const dispose = ctx.slots.register(
        { name: slotName, id: "dsh-relay.origin", locale: "dsh-relay", ...extra },
        RelayOriginBadge
      );
      originMount.done = true;
      return dispose;
    } catch {
      return void 0;
    }
  };
  try {
    ctx.slots.inject("conversation.header.leading", () => {
      const dispose = registerOrigin("conversation.header.leading", {});
      if (dispose) return dispose;
      return ctx.slots.inject("conversation.session.header.actions", () => registerOrigin("conversation.session.header.actions", { order: -10 }));
    });
    ctx.slots.inject("conversation.session.header.actions", () => registerOrigin("conversation.session.header.actions", { order: -10 }));
  } catch {
  }
}

    return module.exports;
  }
});
