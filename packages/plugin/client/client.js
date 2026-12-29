window.__ModuleLoader__.load({
  id: "dsh-relay",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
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
  session: "relay.session",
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
    sessionDevices: Array.isArray(s?.sessionDevices) ? s.sessionDevices.filter((id) => typeof id === "string") : null,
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

// client/device-settings.jsx
var React2 = __toESM(require("react"), 1);

// client/notices.jsx
var React = __toESM(require("react"), 1);
var import_react_dom = require("react-dom");
var lang = (t) => t("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
function createNotices(call, t) {
  const listeners = /* @__PURE__ */ new Set();
  const text = lang(t);
  let toast = "", timer;
  function show(message) {
    clearTimeout(timer);
    toast = message;
    listeners.forEach((f) => f());
    if (toast) timer = setTimeout(() => show(""), 6500);
  }
  async function send(peer, op) {
    if (!peer.maintenance) {
      show(text("\u8BE5\u8BBE\u5907\u7684\u65E7\u7248\u672C\u6536\u4E0D\u5230\u901A\u77E5\u3002\u8BF7\u5148\u5728\u76EE\u6807\u8BBE\u5907\u66F4\u65B0 DSH Relay \u5E76\u91CD\u542F\u3002", "This device cannot receive notices yet. Update DSH Relay locally and restart."));
      return;
    }
    try {
      const reply = await call({ op, target: peer.id, instance: peer.instance });
      if (reply?.received) show(peer.id + " \xB7 " + text("\u5347\u7EA7\u901A\u77E5\u5DF2\u9001\u8FBE\uFF0C\u7531\u76EE\u6807\u8BBE\u5907\u5904\u7406\u3002", "Update notice delivered. The target handles installation."));
    } catch (e) {
      show(e.code === "BUSY" ? text("\u64CD\u4F5C\u9891\u7E41\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "Please retry later.") : text("\u672A\u786E\u8BA4\u9001\u8FBE\uFF0C\u8BF7\u68C0\u67E5\u8BBE\u5907\u8FDE\u63A5\u3002", "Delivery unconfirmed. Check the connection."));
    }
  }
  return {
    get: () => toast,
    subscribe: (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    show,
    renderUpdate(peer) {
      if (peer.maintenance && !peer.mutual) return null;
      const title = (peer.maintenance ? text("\u901A\u77E5\u5347\u7EA7", "Request update") : text("\u5982\u4F55\u5347\u7EA7", "How to update")) + (peer.version ? " \xB7 " + peer.version : "");
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          "data-rm-update": peer.id,
          className: "rmAsk",
          title,
          "aria-label": title + " \xB7 " + (peer.name || peer.id),
          onClick: () => send(peer, "updateNotice")
        },
        peer.maintenance ? /* @__PURE__ */ React.createElement("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "M8 2v8m-3-3 3 3 3-3M2 10v3h12v-3" })) : text("\u9700\u5347\u7EA7", "Update")
      );
    }
  };
}
function UpdatePolicy({ call, text }) {
  const [auto, set] = React.useState(null);
  const [error, setError] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    if (call) void call({ op: "inbox" }).then((r) => {
      if (live) set(!!r.auto);
    }, () => {
      if (live) setError(true);
    });
    return () => {
      live = false;
    };
  }, [call]);
  return /* @__PURE__ */ React.createElement("div", { style: { margin: "18px 0" } }, /* @__PURE__ */ React.createElement("label", null, text("\u6536\u5230\u5347\u7EA7\u901A\u77E5\u65F6", "Update notices"), "\u3000", /* @__PURE__ */ React.createElement(
    "select",
    {
      "data-relay-policy": "",
      disabled: auto === null,
      value: auto ? "auto" : "manual",
      onChange: async (e) => {
        const enabled = e.target.value === "auto";
        try {
          await call({ op: "autoUpdate", enabled, confirm: true });
          set(enabled);
          setError(false);
        } catch {
          setError(true);
        }
      }
    },
    /* @__PURE__ */ React.createElement("option", { value: "manual" }, text("\u6BCF\u6B21\u786E\u8BA4", "Ask every time")),
    /* @__PURE__ */ React.createElement("option", { value: "auto" }, text("\u7A7A\u95F2\u81EA\u52A8\u5347\u7EA7\u5E76\u91CD\u542F", "Update & restart when idle"))
  )), /* @__PURE__ */ React.createElement("p", null, error ? text("\u65E0\u6CD5\u8BFB\u53D6\u6216\u4FDD\u5B58\u5347\u7EA7\u504F\u597D\u3002", "Could not load or save update policy.") : text(
    "\u81EA\u52A8\u5347\u7EA7\u53EA\u54CD\u5E94\u5141\u8BB8\u63A7\u5236\u672C\u673A\u7684\u7EC4\u5185\u8BBE\u5907\u3002\u9700\u8981\u672C\u673A\u6307\u5B9A\u53EF\u4FE1\u7248\u672C\u548C\u5BBF\u4E3B\u91CD\u542F\u652F\u6301\u3002\u672C\u5730\u5B89\u88C5\u5305\u9700\u624B\u52A8\u66F4\u65B0\u3002",
    "Automatic updates only respond to trusted devices. A local release and host restart support are required. File installations require manual updates."
  )));
}
function resultText(state, text) {
  return {
    busy: text("\u6709\u4EFB\u52A1\u6B63\u5728\u8FD0\u884C\uFF0C\u7A7A\u95F2\u540E\u91CD\u8BD5\u3002", "Busy. Will retry when idle."),
    unsupported: text("\u6B64\u5B89\u88C5\u65B9\u5F0F\u6216\u7248\u672C\u4E0D\u652F\u6301\u81EA\u52A8\u5347\u7EA7\u3002\u8BF7\u5728\u672C\u673A\u66F4\u65B0 DSH Relay \u5E76\u91CD\u542F\u3002", "Automatic installation unavailable. Update DSH Relay locally and restart."),
    current: text("\u5DF2\u662F\u672C\u673A\u6307\u5B9A\u7684\u7248\u672C\u3002", "Already at the configured version."),
    applied: text("\u5DF2\u5347\u7EA7\u5E76\u751F\u6548\u3002", "Update applied."),
    "restart-required": text("\u5DF2\u5B89\u88C5\uFF0C\u8BF7\u5728\u672C\u673A\u91CD\u542F DSH\u3002", "Installed. Restart DSH locally."),
    restarting: text("\u5DF2\u5347\u7EA7\uFF0C\u6B63\u5728\u91CD\u542F\u3002", "Updated. Restarting.")
  }[state] || text("\u5347\u7EA7\u672A\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u672C\u673A\u63D2\u4EF6\u7BA1\u7406\u3002", "Update incomplete. Check the local plugin manager.");
}
function NoticeArea({ call, notices, t }) {
  const text = lang(t);
  const toast = React.useSyncExternalStore(notices.subscribe, notices.get);
  const [box, setBox] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const seq = React.useRef(0);
  const refresh = async () => {
    const n = ++seq.current;
    try {
      const r = await call({ op: "inbox" });
      if (seq.current === n) setBox(r);
    } catch {
      if (seq.current === n) setBox(null);
    }
  };
  React.useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(poll, 3e3);
    document.addEventListener("visibilitychange", poll);
    poll();
    return () => {
      clearInterval(timer);
      seq.current++;
      document.removeEventListener("visibilitychange", poll);
    };
  }, [call]);
  const q = box?.items?.[0];
  const decide = async (op) => {
    if (busy) return;
    setBusy(true);
    try {
      await call({ op, target: q?.from, instance: q?.instance, noticeId: q?.id, confirm: true });
    } catch {
      notices.show(text("\u64CD\u4F5C\u5931\u8D25\uFF0C\u7533\u8BF7\u53EF\u80FD\u5DF2\u5931\u6548\u3002", "Action failed. The request may have expired."));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  if (!q && !toast && !box?.result) return null;
  return (0, import_react_dom.createPortal)(/* @__PURE__ */ React.createElement("aside", { "data-relay-notices": "", "aria-live": "polite" }, /* @__PURE__ */ React.createElement("style", null, css), toast && /* @__PURE__ */ React.createElement("div", { role: "status" }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      "data-relay-dismiss-toast": "",
      "aria-label": text("\u5173\u95ED\u63D0\u793A", "Dismiss message") + " \xB7 " + toast,
      onClick: () => notices.show("")
    },
    /* @__PURE__ */ React.createElement("span", null, toast),
    /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, "\xD7")
  )), q ? /* @__PURE__ */ React.createElement("div", { key: q.id, "data-relay-incoming": q.op }, /* @__PURE__ */ React.createElement("strong", null, text("\u5347\u7EA7\u63D0\u9192", "Update notice"), " \xB7 ", q.from), /* @__PURE__ */ React.createElement("p", null, q.accepted ? text("\u7B49\u5F85\u4EFB\u52A1\u7ED3\u675F\uFF0C\u7A7A\u95F2\u540E\u91CD\u8BD5\u3002", "Waiting for idle.") : text("\u68C0\u67E5\u672C\u673A\u6307\u5B9A\u7684 DSH Relay \u7248\u672C\u3002\u7A7A\u95F2\u65F6\u5B89\u88C5\uFF0C\u6309\u9700\u91CD\u542F\u3002", "Check the locally configured DSH Relay release, install when idle and restart if needed.")), /* @__PURE__ */ React.createElement("footer", null, /* @__PURE__ */ React.createElement("button", { disabled: busy, onClick: () => decide("decline") }, text("\u62D2\u7EDD", "Decline")), !q.accepted && /* @__PURE__ */ React.createElement("button", { "data-relay-upgrade": "", disabled: busy, onClick: () => decide("acceptUpdate") }, text("\u7A7A\u95F2\u65F6\u5347\u7EA7\u5E76\u91CD\u542F", "Update and restart when idle")))) : box?.result && /* @__PURE__ */ React.createElement("div", { "data-relay-update-state": box.result.state }, resultText(box.result.state, text), /* @__PURE__ */ React.createElement("footer", null, /* @__PURE__ */ React.createElement("button", { disabled: busy, onClick: () => decide("dismissUpdate") }, text("\u77E5\u9053\u4E86", "Dismiss"))))), document.body);
}
var css = `
[data-relay-notices]{position:fixed;right:16px;bottom:18px;width:min(340px,calc(100vw - 32px));z-index:10004;pointer-events:auto;display:grid;gap:8px;max-height:85vh;overflow:auto}
[data-relay-notices]>div{background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);border:1px solid #8885;border-radius:14px;box-shadow:0 6px 24px #0002;padding:16px;font:13px/1.55 system-ui;overflow-wrap:anywhere}
body[data-ds-dark-theme] [data-relay-notices]{color-scheme:dark}
[data-relay-notices] p{margin:7px 0 12px}
[data-relay-notices] footer{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
[data-relay-notices] button,[data-relay-notices] select{cursor:pointer;color:inherit;font:inherit;border:1px solid #8885;border-radius:7px;padding:5px 10px;background:transparent}
[data-relay-notices] select{width:100%}
[data-relay-notices] option{background:Canvas;color:CanvasText}
[data-relay-notices] button:last-child:not(:only-child){background:#2460bc;color:white;border-color:transparent}
[data-relay-notices] :disabled{opacity:.55;cursor:default}
[data-relay-notices] [data-relay-dismiss-toast]{display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;border:0;padding:0;text-align:start;overflow-wrap:anywhere}
[data-relay-dismiss-toast] [aria-hidden]{font-size:20px;line-height:1}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  /* Match the Host's visible viewport while the software keyboard is open. */
  [data-relay-notices]{
    --rn-height:var(--dsha-mobile-visible-vh,100dvh);
    --rn-gap:calc(env(safe-area-inset-top,0px) + min(64px,var(--rn-height) / 8));
    top:calc(var(--dsha-mobile-viewport-top,0px) + var(--rn-gap));bottom:auto;
    right:calc(10px + env(safe-area-inset-right,0px));
    width:min(360px,100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));
    max-height:calc(var(--rn-height) - var(--rn-gap) - env(safe-area-inset-bottom,0px) - 10px);
    overscroll-behavior:contain;grid-template-columns:minmax(0,1fr)
  }
  [data-relay-notices]>div{padding:12px;font-size:14px}
  [data-relay-notices]>[role=status]{padding-block:4px}
  [data-relay-notices] button{min-height:44px;min-width:44px;white-space:normal}
  [data-relay-notices] footer{flex-wrap:wrap}
}
`;

// client/device-settings.jsx
function DeviceSettings({ call, text, target, index, desk }) {
  const [status, setStatus] = React2.useState(null);
  const [busy, setBusy] = React2.useState(false);
  const [code, setCode] = React2.useState("");
  const [problem, setProblem] = React2.useState("");
  const [disconnected, setDisconnected] = React2.useState(false);
  const ticket = React2.useRef(0);
  const membership = React2.useRef(null);
  const refresh = async () => {
    const n = ++ticket.current;
    try {
      const r = await call({ op: "pair", action: "status" });
      if (n !== ticket.current) return;
      const key = JSON.stringify(r.members.map((p) => [p.id, p.registration, p.allowControl]));
      if (membership.current !== key) {
        membership.current = key;
        if (index.get().devices) void index.refresh();
        void desk.sync();
      }
      setStatus(r);
      setDisconnected(false);
    } catch {
      if (n === ticket.current) {
        setDisconnected(true);
        setStatus(null);
      }
    }
  };
  React2.useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(poll, 2200);
    void refresh();
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      ticket.current++;
      document.removeEventListener("visibilitychange", poll);
    };
  }, [call]);
  React2.useEffect(() => {
    setCode("");
    setProblem("");
  }, [target]);
  const run = async (p) => {
    if (busy) return;
    setProblem("");
    setBusy(true);
    try {
      await call(p);
      if (p.action === "connect") setCode("");
    } catch (e) {
      setProblem({
        BUSY: text("\u5C1D\u8BD5\u6B21\u6570\u8FC7\u591A\u3002\u8BF7\u7B49\u5F85 5 \u5206\u949F\u540E\u518D\u8BD5\u3002", "Too many attempts. Retry in five minutes."),
        DENIED: text("\u8BBE\u5907\u7801\u65E0\u6548\u3001\u5DF2\u8FC7\u671F\u6216\u8BBE\u5907\u4E0D\u5339\u914D\u3002", "Code expired, invalid or from a different device."),
        ALREADY_GROUPED: text("\u8BF7\u7531\u7EC4\u5185\u8BBE\u5907\u751F\u6210\u8BBE\u5907\u7801\uFF0C\u5728\u8981\u52A0\u5165\u7684\u65B0\u8BBE\u5907\u4E0A\u8F93\u5165\u3002", "Generate a code on a group member and enter it on the new device.")
      }[e.code] || text("\u672A\u5B8C\u6210\u64CD\u4F5C\uFF0C\u8BF7\u68C0\u67E5\u8BBE\u5907\u548C\u4E2D\u7EE7\u8FDE\u63A5\u3002", "Action failed. Check the relay connection."));
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const pair = (action, extra) => run({ op: "pair", action, ...extra });
  if (!status) return /* @__PURE__ */ React2.createElement("p", null, disconnected ? text("\u8BBE\u5907\u7BA1\u7406\u4E0D\u53EF\u7528\uFF0C\u8BF7\u68C0\u67E5\u4E2D\u7EE7\u7248\u672C\u548C\u8FDE\u63A5\u3002", "Check relay version and connection.") : text("\u8BFB\u53D6\u8BBE\u5907\u2026", "Loading devices\u2026"));
  const { issued, self, members, connected } = status;
  const destination = target && !members.some((m) => m.id === target) && target !== self.id ? target : "";
  const remove = (p) => {
    if (window.confirm(text("\u5C06 " + p.id + " \u79FB\u51FA\u8BBE\u5907\u7EC4\uFF1F\u5B83\u5C06\u4E0E\u6240\u6709\u7EC4\u5185\u8BBE\u5907\u65AD\u5F00\u4E92\u8BBF\u3002", "Remove " + p.id + " from this group? It will lose access to all group members.")))
      void pair("unpair", { target: p.id, registration: p.registration, confirm: true });
  };
  return /* @__PURE__ */ React2.createElement("div", { className: "dpManage" }, /* @__PURE__ */ React2.createElement("style", null, css2), /* @__PURE__ */ React2.createElement("p", null, text("\u672C\u673A", "This computer"), " \xB7 ", /* @__PURE__ */ React2.createElement("b", null, self.id)), connected && /* @__PURE__ */ React2.createElement("div", { role: "status", className: "dpSuccess" }, text("\u8FDE\u63A5\u6210\u529F", "Connected"), " \xB7 ", connected), /* @__PURE__ */ React2.createElement("div", { className: "dpJoin" }, /* @__PURE__ */ React2.createElement("div", null, /* @__PURE__ */ React2.createElement("strong", null, text("\u8BA9\u5176\u4ED6\u8BBE\u5907\u52A0\u5165", "Invite a device")), /* @__PURE__ */ React2.createElement("p", null, text("\u4EC5\u7ED9\u53EF\u4FE1\u8BBE\u5907\u3002\u65B0\u6210\u5458\u9ED8\u8BA4\u4E0E\u5168\u7EC4\u4E92\u901A\u3002\u542F\u7528\u539F\u751F\u4F1A\u8BDD\u540E\uFF0C\u53EF\u4F7F\u7528\u5F7C\u6B64\u5B8C\u6574\u7684 DSH\uFF0C\u5305\u62EC\u6A21\u578B\u3001\u63D2\u4EF6\u3001\u6587\u4EF6\u5DE5\u5177\u548C\u8BBE\u7F6E\u3002", "Only share with trusted devices. Native access allows all group members to use each other\u2019s full DSH, including models, plugins, file tools and settings.")), issued ? /* @__PURE__ */ React2.createElement(React2.Fragment, null, /* @__PURE__ */ React2.createElement("b", { className: "dpCode", "data-pair-code": "" }, issued.code.slice(0, 4), "-", issued.code.slice(4)), /* @__PURE__ */ React2.createElement("p", null, text("\u4E00\u6B21\u6709\u6548\uFF0C\u5269\u4F59 ", "Single use \xB7 "), Math.max(0, Math.ceil((issued.expiresAt - Date.now()) / 1e3)), " s"), /* @__PURE__ */ React2.createElement("button", { disabled: busy, onClick: () => pair("cancel") }, text("\u53D6\u6D88\u8BBE\u5907\u7801", "Cancel code"))) : /* @__PURE__ */ React2.createElement("button", { "data-pair-generate": "", disabled: busy, onClick: () => pair("generate") }, text("\u751F\u6210\u8BBE\u5907\u7801", "Generate code"))), /* @__PURE__ */ React2.createElement("div", null, /* @__PURE__ */ React2.createElement("strong", null, destination ? text("\u8FDE\u63A5\u5230 ", "Connect to ") + destination : text("\u8FDE\u63A5\u5176\u4ED6\u8BBE\u5907", "Join another device")), /* @__PURE__ */ React2.createElement("p", null, text("\u8F93\u5165\u53EF\u4FE1\u8BBE\u5907\u751F\u6210\u7684\u8BBE\u5907\u7801\u3002\u52A0\u5165\u540E\u9ED8\u8BA4\u4E0E\u5168\u7EC4\u53CC\u5411\u4E92\u901A\uFF0C\u542F\u7528\u539F\u751F\u4F1A\u8BDD\u7684\u8BBE\u5907\u53EF\u76F8\u4E92\u4F7F\u7528\u5B8C\u6574 DSH\u3002\u7F51\u9875\u8BBF\u95EE\u5BC6\u7801\u5355\u72EC\u7BA1\u7406\u3002", "Enter a trusted device\u2019s code. Joining enables mutual access across the group, including full DSH on native-enabled devices. Web PINs remain separate.")), /* @__PURE__ */ React2.createElement("form", { onSubmit: (e) => {
    e.preventDefault();
    if (busy || code.length !== 8) return;
    if (window.matchMedia("(pointer:coarse)").matches) e.currentTarget.elements.deviceCode.blur();
    void pair("connect", { code, ...destination ? { target: destination } : {} });
  } }, /* @__PURE__ */ React2.createElement(
    "input",
    {
      "data-pair-input": "",
      name: "deviceCode",
      inputMode: "numeric",
      enterKeyHint: "go",
      autoComplete: "off",
      "aria-label": text("\u8BBE\u5907\u7801", "Device code"),
      placeholder: "0000-0000",
      value: code.length > 4 ? code.slice(0, 4) + "-" + code.slice(4) : code,
      onChange: (e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))
    }
  ), /* @__PURE__ */ React2.createElement("button", { "data-pair-submit": "", className: "rdPrimary", type: "submit", disabled: busy || code.length !== 8 }, text("\u8FDE\u63A5", "Connect"))))), busy && /* @__PURE__ */ React2.createElement("p", { role: "status" }, text("\u6B63\u5728\u5904\u7406\u2026", "Working\u2026")), problem && /* @__PURE__ */ React2.createElement("p", { role: "alert" }, problem), /* @__PURE__ */ React2.createElement("h3", null, text("\u54EA\u4E9B\u8BBE\u5907\u53EF\u4EE5\u63A7\u5236\u672C\u673A", "Who can control this computer")), /* @__PURE__ */ React2.createElement("p", null, text("\u9ED8\u8BA4\u5141\u8BB8\u5168\u90E8\u7EC4\u5458\u3002\u53D6\u6D88\u52FE\u9009\u540E\uFF0C\u5BF9\u65B9\u4E0D\u80FD\u8BBF\u95EE\u672C\u673A\u4F1A\u8BDD\uFF0C\u4F60\u4ECD\u53EF\u4EE5\u8FDE\u63A5\u5BF9\u65B9\u3002", "All group members are allowed by default. Turning one off blocks its access to this computer only.")), members.length === 0 && /* @__PURE__ */ React2.createElement("p", null, text("\u8FD8\u6CA1\u6709\u8FDE\u63A5\u5176\u4ED6\u8BBE\u5907\u3002", "No other devices connected.")), members.map((p) => /* @__PURE__ */ React2.createElement("div", { key: p.registration, className: "dpMember", "data-pair-member": p.id }, /* @__PURE__ */ React2.createElement("label", null, /* @__PURE__ */ React2.createElement(
    "input",
    {
      type: "checkbox",
      checked: !!p.allowControl,
      "data-pair-allow": p.id,
      disabled: busy,
      onChange: (e) => run({ op: "control", target: p.id, registration: p.registration, enabled: e.target.checked, confirm: true })
    }
  ), /* @__PURE__ */ React2.createElement("span", null, /* @__PURE__ */ React2.createElement("b", null, p.id), " \xB7 ", p.online ? text("\u5728\u7EBF", "Online") : text("\u79BB\u7EBF", "Offline"))), /* @__PURE__ */ React2.createElement("button", { "data-pair-remove": p.id, onClick: () => remove(p), disabled: busy }, text("\u79FB\u51FA\u7EC4", "Remove")))), !!members.length && /* @__PURE__ */ React2.createElement("button", { className: "dpLeave", disabled: busy, onClick: () => remove(self) }, text("\u672C\u673A\u9000\u51FA\u8BBE\u5907\u7EC4", "Leave group")), /* @__PURE__ */ React2.createElement(UpdatePolicy, { call, text }));
}
var css2 = `
.dpManage p{line-height:1.6;color:var(--dsw-alias-label-secondary,inherit);margin:6px 0 12px;overflow-wrap:anywhere}
.dpManage h3{font-size:15px;margin:22px 0 4px}
.dpManage .dpJoin{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px;margin-top:16px}
.dpJoin>div{border:1px solid var(--rd-line,#8884);border-radius:12px;padding:15px;display:flex;flex-direction:column;align-items:start;min-width:0}
.dpJoin>div>strong{overflow-wrap:anywhere}
.dpJoin form,.dpMember,.dpMember label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dpJoin form,.dpJoin>div>button{margin-top:auto}
.dpJoin input,.dpCode{font:600 18px/1.5 ui-monospace,monospace;letter-spacing:.08em}
.dpJoin input{background:transparent;width:146px;color:inherit;padding:4px 9px;border-radius:7px;border:1px solid #8887}
.dpCode{user-select:all;font-size:24px}
.dpManage .dpSuccess{color:var(--rd-blue,#3273d4);font-weight:600;overflow-wrap:anywhere}
.dpMember{padding:9px 0;border-bottom:1px solid var(--rd-line,#8884);justify-content:space-between;overflow-wrap:anywhere}
.dpMember label{cursor:pointer}
.dpMember input[type=checkbox]{width:16px;height:16px;accent-color:#2768c6}
.dpManage .dpLeave{margin-top:12px}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  [data-dsh-session-desk] .dpManage :is(button,select,[data-pair-input]),.dpMember label{min-height:44px}
  [data-dsh-session-desk] .dpManage select{font-size:16px;margin-top:5px}
  .dpManage .dpJoin>div{padding:12px}
  .dpManage .dpJoin form{display:grid;width:100%;grid-template-columns:minmax(0,1fr) auto;gap:8px;scroll-margin-block:12px}
  .dpJoin [data-pair-input]{width:100%;font-size:16px}
  .dpMember{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:5px 0}
  .dpMember label{flex-wrap:nowrap;gap:8px}
  .dpMember input[type=checkbox]{flex:none;width:20px;height:20px;margin:0}
}
`;

// client/workspace-list.jsx
var React4 = __toESM(require("react"), 1);
var import_react_dom2 = require("react-dom");

// client/device-colors.js
var palette = [
  ["#be335c", "#ff84a7"],
  ["#7641c5", "#bc9afa"],
  ["#2464c8", "#77b4ff"],
  ["#b64d0c", "#ffa15b"],
  ["#08775e", "#4ed6ac"],
  ["#087490", "#57d5ef"],
  ["#896000", "#e4c356"],
  ["#a32e9d", "#ee98df"]
];
function deviceColors(peers) {
  const colors = /* @__PURE__ */ new Map();
  const used = /* @__PURE__ */ new Set();
  const ids = [...new Set(peers.map((p) => p.id))].sort();
  for (const id of ids) {
    let hash = 0;
    for (const ch of id) hash = Math.imul(hash, 31) + ch.codePointAt(0) >>> 0;
    let light, dark;
    if (used.size < palette.length) {
      let slot = hash % palette.length;
      while (used.has(slot)) slot = (slot + 1) % palette.length;
      used.add(slot);
      [light, dark] = palette[slot];
    } else {
      const hue = (colors.size - palette.length) * 137.508 % 360;
      light = "hsl(" + hue + " 68% 37%)";
      dark = "hsl(" + hue + " 78% 71%)";
    }
    colors.set(id, { "--rm-light": light, "--rm-dark": dark });
  }
  return colors;
}

// client/session-desk.jsx
var React3 = __toESM(require("react"), 1);
var failure = (e) => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : "UNAVAILABLE";
var blocked = (code) => ["DENIED", "OFFLINE", "UNAVAILABLE", "NOT_FOUND", "HOST_UNAVAILABLE", "SESSION_NOT_FOUND", "WORKSPACE_NOT_FOUND"].includes(code);
var address = ({ target, instance, workspaceId }) => ({ target, instance, workspaceId });
var sameDevice = (a, b) => a.target === b.target && a.instance === b.instance;
var sameWorkspace = (a, b) => sameDevice(a, b) && a.workspaceId === b.workspaceId;
function requestId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
function createSessionDesk(call) {
  const listeners = /* @__PURE__ */ new Set();
  const emptyPages = () => ({ sessions: [], cursors: /* @__PURE__ */ new Set(), next: null, loadingMore: false, refreshing: false, moreError: null });
  let state = { devices: null, panes: [], ...emptyPages(), workspaces: [], visible: [], selection: null };
  let active = false, clock = 0, sequence = 0, scan = 0, selection = 0, listing = 0;
  const reads = /* @__PURE__ */ new Map();
  const writes = /* @__PURE__ */ new Map();
  const update = (fields) => {
    state = { ...state, ...fields };
    listeners.forEach((fn) => fn());
  };
  const pane = (key) => state.panes.find((p) => p.key === key);
  const patch = (key, fields) => update({ panes: state.panes.map((p) => p.key === key ? { ...p, ...fields } : p) });
  const peer = (id) => state.devices?.peers.find((d) => d.id === id);
  function unavailable(route2) {
    const d = peer(route2.target);
    if (!d?.online || !d.instance || d.instance !== route2.instance) return "OFFLINE";
    if (!d.capable || route2.native && !route2.local && !d.native) return "UNAVAILABLE";
    if (!d.local && (d.mutual === false || d.pairing && !d.mutual)) return "DENIED";
    return null;
  }
  const enabled = (route2) => active && !state.problem && !unavailable(route2);
  function lock(route2, reason) {
    if (reason === "SESSION_NOT_FOUND" && route2.key) {
      reads.delete(route2.key);
      writes.delete(route2.key);
      patch(route2.key, { title: "", messages: [], blocked: reason, busy: false, loading: false });
      if (state.selection && sameWorkspace(route2, state.selection)) {
        update({ sessions: state.sessions.filter((row) => row.id !== route2.sessionId) });
      }
      return;
    }
    const fields = {};
    if (state.selection && sameDevice(state.selection, route2)) {
      selection++;
      listing++;
      Object.assign(fields, { ...emptyPages(), workspaces: [], loading: false, error: reason });
    }
    fields.panes = state.panes.map((p) => {
      if (!sameDevice(p, route2)) return p;
      reads.delete(p.key);
      return { ...p, title: "", workspace: "", messages: [], busy: false, loading: false, blocked: reason };
    });
    update(fields);
  }
  async function sync() {
    if (!active) return;
    const ticket = ++scan;
    try {
      const devices = await call({ op: "devices" });
      if (ticket !== scan || !active) return;
      const previous = state.devices;
      if (previous && (previous.self !== devices.self || previous.instance !== devices.instance)) {
        reads.clear();
        writes.clear();
        selection++;
        listing++;
        const panes = previous.self === devices.self ? state.panes.map((p) => ({
          ...p,
          title: "",
          workspace: "",
          messages: [],
          blocked: "OFFLINE",
          retired: true,
          pending: false,
          busy: false,
          loading: false
        })) : [];
        update({
          devices,
          problem: null,
          panes,
          visible: panes.length ? state.visible : [],
          selection: null,
          loading: false,
          ...emptyPages(),
          workspaces: [],
          error: "OFFLINE"
        });
        return;
      }
      update({ devices, problem: null });
      for (const route2 of [state.selection, ...state.panes]) {
        if (route2 && !enabled(route2)) lock(route2, unavailable(route2));
      }
    } catch (e) {
      if (ticket !== scan || !active) return;
      update({ problem: failure(e) });
      for (const route2 of [state.selection, ...state.panes]) if (route2) lock(route2, failure(e));
    }
  }
  async function list(workspaceId, background = false, after = null) {
    const current = state.selection;
    if (!current || !enabled(current) || !state.workspaces.some((w) => w.id === workspaceId)) return;
    if (background && (state.loading || state.loadingMore || state.refreshing || current.workspaceId !== workspaceId)) return;
    if (after && (state.loadingMore || state.loading || state.next !== after || current.workspaceId !== workspaceId)) return;
    const ticket = ++listing;
    const route2 = { ...current, workspaceId };
    if (after) update({ loadingMore: true, refreshing: false, moreError: null });
    else if (background) update({ refreshing: true });
    else update({ ...emptyPages(), selection: route2, loading: true, error: null });
    try {
      const result = await call({ op: "list", ...route2, page: true, ...after ? { after } : {} });
      if (ticket !== listing || !enabled(route2)) return;
      const page = Array.isArray(result) ? { items: result, next: null } : result;
      const rows = page.items.filter((s) => s.workspaceId === workspaceId);
      const keepTail = background && state.cursors.size > 0;
      const all = after ? [...state.sessions, ...rows] : keepTail ? [...rows, ...state.sessions] : rows;
      const unique = /* @__PURE__ */ new Map();
      for (const item of all) if (!unique.has(item.id)) unique.set(item.id, item);
      const cursors = new Set(state.cursors);
      if (after) cursors.add(after);
      const next = keepTail ? state.next : page.next;
      update({
        loading: false,
        refreshing: false,
        loadingMore: false,
        error: null,
        moreError: null,
        sessions: [...unique.values()],
        cursors,
        next: typeof next === "string" && next && !cursors.has(next) ? next : null
      });
    } catch (e) {
      if (ticket !== listing || !active) return;
      if (blocked(failure(e))) lock(route2, failure(e));
      else if (after || background) update({ loadingMore: false, refreshing: false, moreError: failure(e) });
      else update({ loading: false, error: failure(e) });
    }
  }
  function more() {
    if (state.next && state.selection) return list(state.selection.workspaceId, false, state.next);
  }
  async function select(id, preferred) {
    const d = peer(id);
    const route2 = { target: id, instance: d?.instance };
    const ticket = ++selection;
    listing++;
    update({ selection: route2, ...emptyPages(), workspaces: [], loading: false, error: null });
    if (!enabled(route2)) return lock(route2, unavailable(route2));
    update({ loading: true });
    try {
      const { workspaces, all } = await call({ op: "catalog", ...route2 });
      if (ticket !== selection || !enabled(route2)) return;
      const first = workspaces.find((w) => w.id === preferred) ?? workspaces[0];
      if (!first) return lock(route2, all === true ? "WORKSPACE_NOT_FOUND" : "DENIED");
      update({ workspaces });
      await list(first.id);
      if (ticket !== selection || state.error || !enabled(route2)) return;
      for (const p of state.panes) {
        const w = workspaces.find((w2) => w2.id === p.workspaceId);
        if (!state.preview && !p.retired && state.visible.includes(p.key) && sameDevice(p, route2) && w && p.blocked && p.blocked !== "SESSION_NOT_FOUND") {
          patch(p.key, { blocked: null, error: null, workspace: w.name });
          void refresh(p.key);
        }
      }
    } catch (e) {
      if (ticket === selection && active) lock(route2, failure(e));
    }
  }
  async function verifyNative() {
    const ticket = clock;
    const hosts = new Map(state.panes.filter((p) => p.native && !p.local && !p.blocked && enabled(p)).map((p) => [p.target, p]));
    await Promise.all([...hosts.values()].map(async (p) => {
      try {
        await call({ op: "catalog", target: p.target, instance: p.instance });
      } catch (e) {
        if (ticket === clock && active && blocked(failure(e))) lock(p, failure(e));
      }
    }));
  }
  async function refresh(key) {
    const p = pane(key);
    if (p?.native || !p?.sessionId || p.blocked || p.pending || !enabled(p) || reads.has(key)) return;
    const ticket = ++sequence;
    reads.set(key, ticket);
    try {
      const result = await call({ op: "read", ...address(p), sessionId: p.sessionId });
      if (reads.get(key) !== ticket || !enabled(p)) return;
      if (result.id !== p.sessionId || result.workspaceId !== p.workspaceId) return lock(p, "DENIED");
      patch(key, { title: result.title, messages: result.messages, truncated: !!result.truncated, busy: !!result.busy, loading: false, readError: null });
    } catch (e) {
      if (reads.get(key) !== ticket || !active) return;
      if (blocked(failure(e))) lock(p, failure(e));
      else patch(key, { readError: failure(e), loading: false });
    } finally {
      if (reads.get(key) === ticket) reads.delete(key);
    }
  }
  function focus(key) {
    const visible = state.visible.includes(key) ? state.visible : [...state.visible.slice(0, 1), key];
    const panes = state.panes.map((p) => {
      if (p.native || visible.includes(p.key) || p.blocked) return p;
      reads.delete(p.key);
      return { ...p, messages: [], title: "", workspace: "", busy: false, blocked: "HIDDEN" };
    });
    update({ panes, visible, focused: key });
    return resume(key);
  }
  async function show(row, indexed = false) {
    const route2 = state.selection;
    if (!route2 || !enabled(route2) || state.error || state.loading || !route2.workspaceId) return;
    if (row && (!indexed && !state.sessions.some((r) => r.id === row.id) || row.workspaceId !== route2.workspaceId)) return;
    const found = state.panes.find((p) => !p.retired && sameWorkspace(p, route2) && p.sessionId === row?.id);
    if (found) return focus(found.key);
    const key = String(++sequence);
    const machine = peer(route2.target);
    const native = !!(machine.native || machine.local);
    if (native && state.panes.filter((p) => p.native && !p.retired).length >= 6) {
      update({ atLimit: true });
      return;
    }
    const item = {
      ...route2,
      key,
      native,
      local: !!machine.local,
      title: row?.title,
      sessionId: row?.id,
      loading: !!row && !native,
      name: peer(route2.target).name,
      workspace: state.workspaces.find((w) => w.id === route2.workspaceId)?.name,
      messages: [],
      draft: ""
    };
    update({ panes: [...state.panes, item] });
    return focus(key);
  }
  function close(key) {
    if (pane(key)?.pending) return;
    reads.delete(key);
    writes.delete(key);
    const panes = state.panes.filter((p) => p.key !== key);
    const visible = state.visible.filter((k) => k !== key);
    if (!visible.length && panes.length) visible.push(panes[0].key);
    update({ panes, visible, atLimit: false, focused: visible[0] });
    for (const k of visible) void resume(k);
  }
  function draft(key, text) {
    const p = pane(key);
    if (!p || p.native || p.pending || p.draft === text) return;
    if (writes.get(key)?.op !== "cancel") writes.delete(key);
    patch(key, { draft: text, error: null });
  }
  async function submit(key, kind = "send") {
    const p = pane(key);
    if (!p || p.native || !state.visible.includes(key) || p.blocked || p.pending || p.loading || !enabled(p)) return;
    const op = kind === "cancel" ? "cancel" : p.sessionId ? "send" : "create";
    if (op === "cancel" ? !p.busy : p.busy || !p.draft.trim()) return;
    if (op !== "cancel" && new TextEncoder().encode(p.draft).length > 12 * 1024) {
      return patch(key, { error: "TOO_LARGE" });
    }
    let req = writes.get(key);
    if (req?.op !== op) {
      req = { op, ...address(p), requestId: requestId() };
      if (p.sessionId) req.sessionId = p.sessionId;
      if (op !== "cancel") req.text = p.draft;
      writes.set(key, req);
    }
    reads.delete(key);
    patch(key, { pending: true, error: null });
    try {
      const value = await call(req);
      if (!pane(key) || pane(key).retired) return;
      writes.delete(key);
      const fields = { pending: false, draft: op === "cancel" ? p.draft : "" };
      if (op === "create") {
        if (!value?.id || value.workspaceId !== p.workspaceId) {
          patch(key, { pending: false });
          return lock(p, "DENIED");
        }
        fields.sessionId = value.id;
      }
      patch(key, fields);
      if (pane(key).blocked || !enabled(p)) return;
      await refresh(key);
      if (op === "create" && state.selection && sameWorkspace(p, state.selection)) void list(p.workspaceId, true);
    } catch (e) {
      if (!pane(key) || pane(key).retired) return;
      patch(key, { pending: false, error: failure(e) });
      if (blocked(failure(e))) lock(p, failure(e));
    }
  }
  async function resume(key) {
    const p = pane(key);
    if (!p || !enabled(p) || p.blocked !== "HIDDEN") return refresh(key);
    const ticket = clock;
    try {
      const { workspaces } = await call({ op: "catalog", target: p.target, instance: p.instance });
      if (clock !== ticket || !enabled(p) || pane(key)?.blocked !== "HIDDEN") return;
      const w = workspaces.find((entry) => entry.id === p.workspaceId);
      if (!w) return lock(p, "DENIED");
      patch(key, { workspace: w.name, blocked: null, loading: !!p.sessionId });
      await refresh(key);
    } catch (e) {
      if (clock === ticket && active) lock(p, failure(e));
    }
  }
  async function restore(position, ticket) {
    const original = selection;
    const current = () => ticket === clock && original === selection && active && !state.preferences && !state.panes.length && position.self === state.devices?.self && position.instance === state.devices.instance;
    if (!current() || !Array.isArray(position.entries)) return;
    const verified = await Promise.all(position.entries.slice(0, 2).map(async (item) => {
      if (!item?.sessionId || !item.workspaceId || !enabled(item)) return null;
      try {
        const { target, instance, workspaceId, sessionId } = item;
        const { workspaces } = await call({ op: "catalog", target, instance });
        const workspace = workspaces.find((w) => w.id === workspaceId);
        if (!workspace || !current() || !enabled(item)) return null;
        const view = await call({ op: "read", target, instance, workspaceId, sessionId });
        if (!current() || !enabled(item) || view.id !== sessionId || view.workspaceId !== workspaceId) return null;
        return {
          target,
          instance,
          workspaceId,
          sessionId,
          key: String(++sequence),
          draft: "",
          native: !!(peer(target).native || peer(target).local),
          local: !!peer(target).local,
          title: view.title,
          messages: view.messages,
          busy: !!view.busy,
          truncated: !!view.truncated,
          workspace: workspace.name,
          name: peer(target).name
        };
      } catch {
        return null;
      }
    }));
    if (!current()) return;
    const panes = verified.filter((p) => p && enabled(p));
    if (!panes.length) return;
    const focused = panes.includes(verified[position.focus]) ? verified[position.focus] : panes[0];
    update({ panes, visible: panes.map((p) => p.key), focused: focused.key });
  }
  async function open(target, { preview = false, preferences = false, entry = null, resume: position = null } = {}) {
    active = true;
    update({ inView: true, preview, preferences });
    const ticket = ++clock;
    await sync();
    if (ticket !== clock || !active || state.problem || preferences) return;
    if (position && !target && !entry && !preview && !state.panes.length) {
      return restore(position, ticket);
    }
    if (target) {
      const match = state.panes.find((p) => !p.retired && p.target === target && p.instance === peer(target)?.instance);
      const visible = match ? state.visible.includes(match.key) ? state.visible : [match.key] : [];
      update({ visible, focused: match?.key });
    }
    if (entry) {
      const route2 = { target: entry.peer.id, instance: entry.peer.instance, workspaceId: entry.workspaceId };
      if (!enabled(route2)) return lock(route2, unavailable(route2));
      await select(route2.target, route2.workspaceId);
      if (ticket !== clock || !active || state.error || !enabled(route2)) return;
      if (!state.selection || !sameWorkspace(route2, state.selection)) return lock(route2, "DENIED");
      const row = entry.id ? { id: entry.id, workspaceId: route2.workspaceId, title: entry.title } : void 0;
      await show(row, true);
      if (ticket === clock && active) await Promise.all(state.visible.map(resume));
      return;
    }
    const selected = state.selection;
    if (target || selected) await select(target || selected.target, selected?.workspaceId);
    if (!preview && ticket === clock && active) await Promise.all(state.visible.map(resume));
  }
  function hide() {
    active = false;
    clock++;
    scan++;
    selection++;
    listing++;
    reads.clear();
    update({ inView: false, preview: false, preferences: false, ...emptyPages(), workspaces: [], panes: state.panes.map((p) => ({
      ...p,
      title: "",
      workspace: "",
      messages: [],
      busy: false,
      blocked: p.blocked || "HIDDEN",
      loading: false
    })) });
  }
  return {
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    verifyNative,
    nativeOpened(key, data) {
      const p = pane(key);
      if (!p?.native || p.blocked || !enabled(p) || !sameWorkspace(p, data) || typeof data.sessionId !== "string" || !data.sessionId || data.sessionId.length > 256 || p.sessionId && p.sessionId !== data.sessionId && !(data.type === "relay-native-navigated" && data.previous === p.sessionId)) return false;
      patch(key, {
        sessionId: data.sessionId,
        loading: false,
        ...typeof data.title === "string" && data.title.trim() ? { title: data.title.slice(0, 200) } : {}
      });
      return true;
    },
    markFocused(key) {
      if (state.focused !== key && state.visible.includes(key)) update({ focused: key });
    },
    sidebar: (wide) => update({ sidebar: wide }),
    preferences: (preferences) => update({ preferences }),
    open,
    hide,
    select,
    list,
    more,
    show,
    focus,
    close,
    draft,
    submit,
    refresh,
    sync
  };
}
function machineGroups(peers) {
  const groups = { local: [], online: [], upgrade: [], offline: [] };
  for (const p of peers) {
    const kind = p.local ? "local" : !p.online ? "offline" : p.capable ? "online" : "upgrade";
    groups[kind].push(p);
  }
  return Object.entries(groups).filter(([, rows]) => rows.length).map(([kind, peers2]) => ({ kind, peers: peers2 }));
}
var translate = (t) => t?.("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
function errorRenderer(text) {
  const errors = {
    DENIED: text("\u5C1A\u672A\u8FDE\u63A5\uFF0C\u8BF7\u5728\u8BBE\u5907\u7BA1\u7406\u4E2D\u8F93\u5165\u8BBE\u5907\u7801\u3002", "Enter the device code under Device management to connect."),
    OFFLINE: text("\u8FDE\u63A5\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u8BBE\u5907\u3002", "Connection changed. Select the device again."),
    UNAVAILABLE: text("\u670D\u52A1\u4E0D\u53EF\u7528\uFF0C\u8BF7\u786E\u8BA4\u4E2D\u7EE7\u548C\u4E24\u7AEF\u63D2\u4EF6\u90FD\u652F\u6301\u591A\u7AEF\u4F1A\u8BDD\u3002", "Check that the relay and both plugins support device sessions."),
    TIMEOUT: text("\u8BF7\u6C42\u8D85\u65F6\uFF0C\u8BF7\u5148\u6838\u5BF9\u7ED3\u679C\u518D\u91CD\u8BD5\u3002", "Timed out. Check the result before retrying."),
    TOO_LARGE: text("\u4F1A\u8BDD\u6570\u636E\u8FC7\u5927\uFF0C\u8BF7\u524D\u5F80\u76EE\u6807\u673A\u67E5\u770B\u8BB0\u5F55\u5E76\u6838\u5BF9\u7ED3\u679C\u3002", "Response too large. Check the original chat on the host."),
    MESSAGE_TOO_LARGE: text("\u6D88\u606F\u8FC7\u957F\uFF0C\u8BF7\u6838\u5BF9\u4F1A\u8BDD\u540E\u62C6\u5206\u53D1\u9001\u3002\u6BCF\u6761\u4E0A\u9650 12 KiB\u3002", "Check the chat and split long messages into parts under 12 KiB."),
    REQUEST_CONFLICT: text("\u8BF7\u6C42\u51B2\u7A81\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\uFF0C\u907F\u514D\u91CD\u590D\u53D1\u9001\u3002", "Request conflict. Check the chat to avoid sending twice."),
    HOST_ERROR: text("\u76EE\u6807\u8BBE\u5907\u5904\u7406\u5931\u8D25\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\u518D\u91CD\u8BD5\u3002", "Host error. Check the chat before retrying."),
    SESSION_NOT_FOUND: text("\u4F1A\u8BDD\u4E0D\u53EF\u7528\uFF0C\u8BF7\u4ECE\u5217\u8868\u91CD\u65B0\u9009\u62E9\u3002", "Session unavailable. Select it from the list again."),
    WORKSPACE_NOT_FOUND: text("\u5DE5\u4F5C\u533A\u4E0D\u53EF\u7528\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u3002", "Workspace unavailable. Select another workspace."),
    HOST_UNAVAILABLE: text("\u76EE\u6807\u8BBE\u5907\u6682\u65F6\u65E0\u6CD5\u5904\u7406\u4F1A\u8BDD\u3002", "Session service unavailable on this device."),
    HOST_TIMEOUT: text("\u76EE\u6807\u8BBE\u5907\u54CD\u5E94\u8D85\u65F6\uFF0C\u8BF7\u5148\u6838\u5BF9\u4F1A\u8BDD\u3002", "Host timed out. Check the chat before retrying."),
    HIDDEN: text("\u6B63\u5728\u6838\u5BF9\u8BBF\u95EE\u6743\u9650\u2026", "Checking access\u2026"),
    BUSY: text("\u4F1A\u8BDD\u6B63\u5728\u8FD0\u884C\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "This session is busy. Try again shortly.")
  };
  const error = (code) => code ? /* @__PURE__ */ React3.createElement("div", { className: "rdError", role: "alert" }, errors[code] || text("\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u91CD\u8BD5\u3002", "Request failed. Please retry.")) : null;
  return error;
}
function Computer({ size = 16 }) {
  return /* @__PURE__ */ React3.createElement(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React3.createElement("rect", { x: "2.5", y: "4", width: "19", height: "13.5", rx: "2.2" }),
    /* @__PURE__ */ React3.createElement("path", { d: "M12 17.5V21M8 21h8" })
  );
}
function DeviceTree({ desk, state, text, onShow, colors }) {
  const route2 = state.selection;
  const peers = state.devices?.peers || [];
  const active = peers.find((p) => p.id === route2?.target);
  const error = errorRenderer(text);
  const [folded, fold] = React3.useState({ offline: true });
  const [collapsed, collapse] = React3.useState(null);
  const names = {
    local: text("\u672C\u673A", "Here"),
    online: text("\u5728\u7EBF\u8BBE\u5907", "Online"),
    upgrade: text("\u9700\u5347\u7EA7", "Update required"),
    offline: text("\u79BB\u7EBF", "Offline")
  };
  const show = (row) => {
    desk.preferences(false);
    void desk.show(row);
    onShow?.();
  };
  return /* @__PURE__ */ React3.createElement("nav", { className: "rdTree", "data-dsh-session-tree": "", "aria-label": text("\u6309\u673A\u5668\u5206\u7EC4", "By device") }, !peers.length && /* @__PURE__ */ React3.createElement("p", null, state.devices ? text("\u6682\u65E0\u8BBE\u5907", "No devices") : text("\u8FDE\u63A5\u4E2D\u2026", "Connecting\u2026")), machineGroups(peers).map(({ kind, peers: rows }) => /* @__PURE__ */ React3.createElement("div", { className: "rdCluster", "data-device-group": kind, key: kind }, /* @__PURE__ */ React3.createElement(
    "button",
    {
      className: "rdCategory",
      "aria-expanded": !folded[kind],
      onClick: () => fold({ ...folded, [kind]: !folded[kind] })
    },
    /* @__PURE__ */ React3.createElement("i", { className: "rdCaret" }),
    names[kind],
    /* @__PURE__ */ React3.createElement("span", null, rows.length)
  ), !folded[kind] && rows.map((peer) => {
    const expanded = peer === active && collapsed !== peer.id && peer.capable && peer.online;
    const opened = state.panes.filter((p) => p.target === peer.id && state.visible.includes(p.key) && !p.blocked);
    return /* @__PURE__ */ React3.createElement("div", { key: peer.id, className: "rdMachine" }, /* @__PURE__ */ React3.createElement(
      "button",
      {
        type: "button",
        "data-desk-device": peer.id,
        className: "rdItem rdDevice",
        title: peer.id,
        disabled: !!state.problem || !peer.online || !peer.capable,
        "aria-expanded": expanded,
        "aria-pressed": expanded,
        onClick: () => {
          if (state.preferences) desk.preferences(false);
          else if (expanded) {
            collapse(peer.id);
            return;
          }
          collapse(null);
          void desk.select(peer.id);
        }
      },
      /* @__PURE__ */ React3.createElement("span", { className: "rdGlyph", style: colors.get(peer.id) }, /* @__PURE__ */ React3.createElement(Computer, { size: 15 })),
      /* @__PURE__ */ React3.createElement("span", null, peer.name || peer.id),
      /* @__PURE__ */ React3.createElement("i", { className: "rdDot" })
    ), !expanded && opened.map((p) => /* @__PURE__ */ React3.createElement(
      "button",
      {
        key: p.key,
        className: "rdItem rdShortcut",
        onClick: () => {
          desk.preferences(false);
          onShow?.();
          void desk.focus(p.key);
        }
      },
      /* @__PURE__ */ React3.createElement("span", null, p.title || text("\u65B0\u4F1A\u8BDD", "New session"))
    )), expanded && route2 && !state.preferences && /* @__PURE__ */ React3.createElement("div", { className: "rdGroup" }, /* @__PURE__ */ React3.createElement("div", { className: "rdLabel" }, text("\u5DE5\u4F5C\u533A", "Workspace")), state.workspaces.length > 0 && /* @__PURE__ */ React3.createElement(
      "select",
      {
        "aria-label": text("\u5DE5\u4F5C\u533A", "Workspace"),
        value: route2.workspaceId || "",
        onChange: (event) => desk.list(event.target.value)
      },
      state.workspaces.map((w) => /* @__PURE__ */ React3.createElement("option", { key: w.id, value: w.id }, w.name || w.id))
    ), error(state.error), state.error && active?.capable && active.online && /* @__PURE__ */ React3.createElement("button", { onClick: () => desk.select(active.id) }, text("\u91CD\u65B0\u68C0\u67E5", "Check again")), !state.error && route2.workspaceId && /* @__PURE__ */ React3.createElement("button", { className: "rdNew", "data-desk-new": "", disabled: state.loading, onClick: () => show() }, "\uFF0B ", text("\u65B0\u5EFA\u4F1A\u8BDD", "New session")), /* @__PURE__ */ React3.createElement("div", { className: "rdList" }, state.loading && /* @__PURE__ */ React3.createElement("p", null, text("\u52A0\u8F7D\u4E2D\u2026", "Loading\u2026")), state.sessions.map((row) => /* @__PURE__ */ React3.createElement(
      "button",
      {
        className: "rdItem",
        key: row.id,
        "data-desk-session": row.id,
        title: row.title,
        "aria-pressed": state.panes.some((p) => state.visible.includes(p.key) && p.sessionId === row.id && sameWorkspace(p, route2)),
        onClick: () => show(row)
      },
      /* @__PURE__ */ React3.createElement("span", null, row.title || text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled"))
    )), error(state.moreError), state.next && /* @__PURE__ */ React3.createElement("button", { "data-desk-more": "", className: "rdItem", disabled: state.loadingMore, onClick: () => desk.more() }, state.loadingMore ? text("\u52A0\u8F7D\u4E2D\u2026", "Loading\u2026") : text("\u52A0\u8F7D\u66F4\u591A", "Load more")))));
  }))));
}
function SessionDesk({ desk, t, request, onClose, policy }) {
  const text = translate(t);
  const state = React3.useSyncExternalStore(desk.subscribe, desk.get);
  const preferences = !!state.preferences;
  const colors = deviceColors(state.devices?.peers || []);
  const panel = React3.useRef(null);
  React3.useEffect(() => {
    const el = panel.current;
    const vp = window.visualViewport;
    if (!el || !vp) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const available = Math.floor(vp.height + vp.offsetTop - top);
      if (available > 0) el.style.setProperty("--rd-available-height", available + "px");
    };
    fit();
    vp.addEventListener("resize", fit);
    vp.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      vp.removeEventListener("resize", fit);
      vp.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  const [browse, setBrowse] = React3.useState(!request?.entry && !request?.resume);
  React3.useEffect(() => {
    let stopped = false, timer, tick = 0;
    const poll = async () => {
      if (stopped) return;
      if (!document.hidden && !desk.get().preferences) {
        await desk.sync();
        if (stopped) return;
        const s = desk.get();
        if (++tick % 2 === 0) void desk.verifyNative();
        if (tick % 5 === 0 && !s.loading && !s.error && s.selection?.workspaceId) {
          void desk.list(s.selection.workspaceId, true);
        }
        for (const key of s.visible) {
          const p = s.panes.find((item) => item.key === key);
          if (p?.busy || tick % 3 === 0) void desk.refresh(key);
        }
      }
      if (!stopped) timer = setTimeout(poll, 2400);
    };
    setBrowse(!request?.entry && !request?.resume);
    void desk.open(request?.target, { preferences: !!request?.preferences, entry: request?.entry, resume: request?.resume }).then(() => {
      if (!stopped) timer = setTimeout(poll, 2400);
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [request, desk]);
  React3.useEffect(() => () => desk.hide(), [desk]);
  const error = errorRenderer(text);
  const paneName = (p) => p.blocked === "HIDDEN" ? text("\u5DF2\u6536\u8D77", "Collapsed") : p.blocked ? text("\u6682\u505C\u8BBF\u95EE", "Access paused") : p.title || text("\u65B0\u4F1A\u8BDD", "New session");
  const activate = (key) => {
    desk.preferences(false);
    setBrowse(false);
    void desk.focus(key);
  };
  const current = state.panes.findIndex((p) => p.key === state.focused);
  const switching = preferences || !state.sidebar && browse || current < 0;
  return /* @__PURE__ */ React3.createElement(
    "section",
    {
      ref: panel,
      "data-dsh-session-desk": "",
      "aria-label": text("\u591A\u7AEF\u4F1A\u8BDD", "Device sessions"),
      onKeyDown: (event) => {
        if (event.target.tagName === "TEXTAREA") event.stopPropagation();
      }
    },
    /* @__PURE__ */ React3.createElement("style", null, deskCss),
    /* @__PURE__ */ React3.createElement("header", { className: "rdTop" }, /* @__PURE__ */ React3.createElement("button", { className: "rdClose", "aria-label": text("\u8FD4\u56DE\u672C\u673A\u4F1A\u8BDD", "Back to local chat"), title: text("\u8FD4\u56DE\u672C\u673A\u4F1A\u8BDD", "Back to local chat"), onClick: onClose }, "\u2190"), !state.sidebar && /* @__PURE__ */ React3.createElement("button", { className: "rdBrowseToggle", "aria-pressed": browse, onClick: () => {
      desk.preferences(false);
      setBrowse((v) => !v);
    } }, /* @__PURE__ */ React3.createElement(Computer, null), text("\u8BBE\u5907", "Devices")), /* @__PURE__ */ React3.createElement("div", { className: "rdTabs" }, state.panes.map((p) => /* @__PURE__ */ React3.createElement(
      "button",
      {
        key: p.key,
        title: paneName(p),
        "aria-pressed": !preferences && state.visible.includes(p.key),
        onClick: () => activate(p.key)
      },
      p.name || p.target,
      " \xB7 ",
      paneName(p)
    ))), /* @__PURE__ */ React3.createElement("div", { className: "rdCompact" }, state.panes.length > 0 && /* @__PURE__ */ React3.createElement("label", null, /* @__PURE__ */ React3.createElement("span", { className: switching ? void 0 : "rdCountLabel" }, text("\u4F1A\u8BDD", "Chats")), !switching && current + 1 + "/" + state.panes.length, /* @__PURE__ */ React3.createElement("svg", { width: "13", height: "13", viewBox: "0 0 16 16", "aria-hidden": "true" }, /* @__PURE__ */ React3.createElement("path", { d: "M3 6l5 5 5-5", fill: "none", stroke: "currentColor", strokeWidth: "1.6" })), /* @__PURE__ */ React3.createElement(
      "select",
      {
        "data-desk-switch": "",
        "aria-label": text("\u5207\u6362\u4F1A\u8BDD", "Switch chat"),
        value: switching ? "" : state.focused,
        onChange: (e) => {
          if (e.target.value) activate(e.target.value);
        }
      },
      switching && /* @__PURE__ */ React3.createElement("option", { disabled: true, value: "" }, text("\u9009\u62E9\u4F1A\u8BDD", "Choose a chat")),
      state.panes.map((p) => /* @__PURE__ */ React3.createElement("option", { key: p.key, value: p.key }, p.name || p.target, " \xB7 ", paneName(p)))
    ))), /* @__PURE__ */ React3.createElement("button", { "data-desk-settings": "", "aria-pressed": preferences, onClick: () => desk.preferences(!preferences) }, text("\u8BBE\u5907\u7BA1\u7406", "Device management"))),
    error(state.problem),
    state.atLimit && /* @__PURE__ */ React3.createElement("div", { className: "rdError", role: "alert" }, text("\u5DF2\u6253\u5F00 6 \u4E2A\u539F\u751F\u4F1A\u8BDD\uFF0C\u8BF7\u5148\u5173\u95ED\u4E00\u4E2A\u4F1A\u8BDD\u9762\u677F\u3002", "Six native chats are open. Close a pane to open another.")),
    preferences ? /* @__PURE__ */ React3.createElement("section", { className: "rdPreferences" }, /* @__PURE__ */ React3.createElement("h2", null, text("\u8BBE\u5907\u7BA1\u7406", "Device management")), policy?.(text)) : null,
    /* @__PURE__ */ React3.createElement("div", { hidden: preferences, className: "rdBody" + (!state.sidebar && (browse || !state.visible.length) ? " rdBrowse" : "") }, !state.sidebar && (browse || !state.visible.length) && /* @__PURE__ */ React3.createElement("aside", { className: "rdNav" }, /* @__PURE__ */ React3.createElement(DeviceTree, { desk, state, colors, text, onShow: () => setBrowse(false) })), /* @__PURE__ */ React3.createElement("div", { className: "rdMain" }, !state.visible.length && /* @__PURE__ */ React3.createElement("div", { className: "rdEmpty" }, /* @__PURE__ */ React3.createElement(Computer, { size: 30 }), /* @__PURE__ */ React3.createElement("strong", null, text("\u9009\u62E9\u673A\u5668\uFF0C\u6253\u5F00\u4F1A\u8BDD", "Choose a device to get started")), /* @__PURE__ */ React3.createElement("p", null, text("\u5C55\u5F00\u5DE6\u4FA7\u7684\u673A\u5668\u53EF\u65B0\u5EFA\u6216\u7EE7\u7EED\u4F1A\u8BDD\u3002\u6253\u5F00\u7B2C\u4E8C\u6761\u4F1A\u8BDD\u5373\u53EF\u5E76\u6392\u67E5\u770B\u3002", "Choose a device on the left to start or resume a chat. Open another to view both side by side."))), /* @__PURE__ */ React3.createElement("div", { className: "rdPanes" }, state.panes.filter((p) => state.visible.includes(p.key) || p.native && !p.blocked).map((p) => {
      const Component = p.native ? NativePane : Pane;
      return /* @__PURE__ */ React3.createElement(
        Component,
        {
          key: p.key,
          p,
          title: paneName(p),
          desk,
          text,
          error,
          hidden: !state.visible.includes(p.key),
          focused: state.focused === p.key,
          color: colors.get(p.target)
        }
      );
    }))))
  );
}
function NativePane({ p, title, desk, text, error, focused, color, hidden }) {
  const frame = React3.useRef(null);
  const [large, enlarge] = React3.useState(false);
  const [state, setState] = React3.useState("loading");
  const [attempt, retry] = React3.useState(0);
  React3.useEffect(() => {
    if (p.blocked || !frame.current) return;
    const el = frame.current;
    const origin = location.origin;
    const nonce = requestId();
    let done = false;
    const fail = () => {
      done = true;
      setState("failed");
    };
    const timeout = window.setTimeout(fail, 45e3);
    const matches = (data) => data?.target === p.target && data.instance === p.instance;
    const receive = (event) => {
      if (event.origin !== origin || !el.contentWindow || event.source !== el.contentWindow) return;
      const data = event.data;
      if (data?.type === "relay-native-error" && (!data.nonce || data.nonce === nonce)) return fail();
      if (!matches(data)) return;
      if (["relay-native-title", "relay-native-navigated"].includes(data.type) && data.nonce === nonce && done) {
        if (!desk.nativeOpened(p.key, data)) fail();
        return;
      }
      if (done) return;
      if (data.type === "relay-native-ready") {
        el.contentWindow.postMessage({ type: "relay-native-open", nonce, ...address(p), sessionId: p.sessionId }, origin);
      } else if (data.type === "relay-native-opened" && data.nonce === nonce) {
        if (!desk.nativeOpened(p.key, data)) return fail();
        done = true;
        window.clearTimeout(timeout);
        setState("visible");
      }
    };
    const focus = () => desk.markFocused(p.key);
    const loaded = () => {
      try {
        el.contentWindow.addEventListener("focus", focus);
      } catch {
        fail();
      }
    };
    setState("loading");
    window.addEventListener("message", receive);
    el.addEventListener("load", loaded);
    const base = new URL(p.local ? "index.html" : "dsh-native/" + p.instance + "/", document.baseURI);
    if (base.origin === origin && (p.local || /^[a-f0-9]{32}$/.test(p.instance))) el.src = base.href + "#dsh-relay-native=1";
    else fail();
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("message", receive);
      el.removeEventListener("load", loaded);
      try {
        el.contentWindow?.removeEventListener("focus", focus);
      } catch {
      }
    };
  }, [desk, p.key, p.blocked, attempt]);
  const name2 = p.name || p.target;
  React3.useEffect(() => {
    if (hidden || !focused) enlarge(false);
  }, [hidden, focused]);
  return /* @__PURE__ */ React3.createElement("section", { hidden, className: "rdPane", "data-expanded": large || void 0, "data-desk-pane": p.target, "data-session-id": p.sessionId, "data-focused": focused || void 0 }, /* @__PURE__ */ React3.createElement("div", { className: "rdPaneTop rdNativeTop" }, /* @__PURE__ */ React3.createElement("span", null, /* @__PURE__ */ React3.createElement("i", { className: "rdMarker", style: color }), name2, p.workspace && p.workspace !== name2 ? " \xB7 " + p.workspace : ""), /* @__PURE__ */ React3.createElement(
    "button",
    {
      className: "rdExpand",
      "aria-label": large ? text("\u8FD8\u539F\u4F1A\u8BDD", "Restore pane") : text("\u5C55\u5F00\u4F1A\u8BDD", "Expand pane"),
      title: large ? text("\u8FD8\u539F\u4F1A\u8BDD", "Restore pane") : text("\u5C55\u5F00\u4F1A\u8BDD", "Expand pane"),
      onClick: () => {
        desk.markFocused(p.key);
        enlarge(!large);
      }
    },
    /* @__PURE__ */ React3.createElement("svg", { width: "15", height: "15", viewBox: "0 0 16 16", stroke: "currentColor", strokeWidth: "1.5", fill: "none", "aria-hidden": "true" }, /* @__PURE__ */ React3.createElement("path", { d: large ? "M6 1v5H1M10 15v-5h5M1 6l5-5m9 9-5 5" : "M2 7V2h5M14 9v5H9M2 2l5 5m7 7-5-5" }))
  ), /* @__PURE__ */ React3.createElement("button", { "aria-label": text("\u5173\u95ED\u4F1A\u8BDD\u9762\u677F", "Close pane"), onClick: () => desk.close(p.key) }, "\xD7")), /* @__PURE__ */ React3.createElement("div", { className: "rdNative" }, p.blocked ? error(p.blocked) : /* @__PURE__ */ React3.createElement(React3.Fragment, null, /* @__PURE__ */ React3.createElement(
    "iframe",
    {
      ref: frame,
      key: attempt,
      "data-native-view": p.target,
      referrerPolicy: "no-referrer",
      style: { visibility: state === "visible" ? "visible" : "hidden" },
      title: name2 + " \xB7 " + title
    }
  ), state !== "visible" && /* @__PURE__ */ React3.createElement("div", { className: "rdWait", role: "status" }, state === "loading" ? text("\u6B63\u5728\u6253\u5F00\u539F\u751F\u4F1A\u8BDD\u2026", "Opening original conversation\u2026") : /* @__PURE__ */ React3.createElement(React3.Fragment, null, /* @__PURE__ */ React3.createElement("p", null, text("\u65E0\u6CD5\u663E\u793A\u76EE\u6807\u673A\u7684\u4F1A\u8BDD\uFF0C\u8BF7\u68C0\u67E5\u8FDE\u63A5\u548C\u8BBE\u5907\u6743\u9650\u3002", "Check the device connection and permissions.")), /* @__PURE__ */ React3.createElement("button", { onClick: () => retry((v) => v + 1) }, text("\u91CD\u65B0\u6253\u5F00", "Try again")))))));
}
function Pane({ p, title, desk, text, error, focused, color }) {
  const log = React3.useRef(null);
  const following = React3.useRef(true);
  React3.useEffect(() => {
    if (log.current && following.current) log.current.scrollTop = log.current.scrollHeight;
  }, [p.messages, focused]);
  const disabled = !!p.blocked || !!p.pending || p.loading;
  React3.useEffect(() => {
    const el = log.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (following.current && el.clientHeight) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const submit = () => {
    following.current = true;
    void desk.submit(p.key);
  };
  const destination = p.name || p.target;
  return /* @__PURE__ */ React3.createElement("section", { className: "rdPane", "data-desk-pane": p.target, "data-session-id": p.sessionId, "data-focused": focused || void 0 }, /* @__PURE__ */ React3.createElement("div", { className: "rdPaneTop" }, /* @__PURE__ */ React3.createElement("div", null, /* @__PURE__ */ React3.createElement("strong", null, /* @__PURE__ */ React3.createElement("span", { "aria-hidden": "true", className: "rdMarker", style: color }), destination), /* @__PURE__ */ React3.createElement("div", { title }, p.workspace && p.workspace + " / ", title)), /* @__PURE__ */ React3.createElement("button", { "aria-label": text("\u5173\u95ED\u4F1A\u8BDD\u9762\u677F", "Close pane"), disabled: p.pending, onClick: () => {
    if (!p.draft || window.confirm(text("\u5173\u95ED\u6B64\u9762\u677F\u5E76\u4E22\u5F03\u672A\u53D1\u9001\u7684\u8349\u7A3F\uFF1F", "Close this pane and discard its draft?"))) desk.close(p.key);
  } }, "\xD7")), /* @__PURE__ */ React3.createElement("div", { className: "rdLog", ref: log, onScroll: ({ currentTarget: el }) => {
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  } }, p.loading && /* @__PURE__ */ React3.createElement("p", null, text("\u8BFB\u53D6\u4F1A\u8BDD\u2026", "Loading messages\u2026")), error(p.blocked), !p.blocked && p.truncated && /* @__PURE__ */ React3.createElement("p", null, text("\u4EC5\u5C55\u793A\u6700\u8FD1\u7684\u6D88\u606F\uFF0C\u5B8C\u6574\u8BB0\u5F55\u8BF7\u5728\u76EE\u6807\u673A\u67E5\u770B\u3002", "Recent messages only. Open the original session for its full history.")), !p.blocked && p.messages.map((m, i) => /* @__PURE__ */ React3.createElement("div", { className: "rdMessage " + (m.role === "user" ? "rdMine" : ""), key: i }, /* @__PURE__ */ React3.createElement("small", null, m.role === "user" ? text("\u4F60", "You") : destination), /* @__PURE__ */ React3.createElement("div", null, m.text))), !p.sessionId && !p.blocked && /* @__PURE__ */ React3.createElement("p", null, text("\u9996\u6761\u6D88\u606F\u5C06\u5728\u6240\u9009\u5DE5\u4F5C\u533A\u521B\u5EFA\u4F1A\u8BDD\u3002", "Your first message starts a session in this workspace.")), p.busy && /* @__PURE__ */ React3.createElement("p", { role: "status" }, text("\u6B63\u5728\u8FD0\u884C\u2026", "Running\u2026"))), /* @__PURE__ */ React3.createElement("div", { className: "rdCompose" }, !p.blocked && error(p.error === "TOO_LARGE" ? "MESSAGE_TOO_LARGE" : p.error || p.readError), /* @__PURE__ */ React3.createElement(
    "textarea",
    {
      rows: "3",
      onFocus: () => desk.markFocused(p.key),
      readOnly: disabled,
      value: p.draft,
      "aria-label": text("\u53D1\u9001\u5230 ", "Send to ") + destination,
      placeholder: text("\u53D1\u9001\u5230 ", "Send to ") + destination,
      onChange: (event) => desk.draft(p.key, event.target.value),
      onKeyDown: (event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (!p.busy && !disabled) submit();
        }
      }
    }
  ), /* @__PURE__ */ React3.createElement("div", { className: "rdComposeBar" }, /* @__PURE__ */ React3.createElement("small", null, p.target), p.busy ? /* @__PURE__ */ React3.createElement("button", { "data-desk-cancel": "", disabled, onClick: () => desk.submit(p.key, "cancel") }, text("\u505C\u6B62", "Stop")) : /* @__PURE__ */ React3.createElement("button", { "data-desk-send": "", className: "rdPrimary", title: "Ctrl / \u2318 + Enter", disabled: disabled || !p.draft.trim(), onClick: submit }, p.pending ? text("\u53D1\u9001\u4E2D\u2026", "Sending\u2026") : text("\u53D1\u9001", "Send")))));
}
var deskCss = `
[data-dsh-session-desk],[data-dsh-session-tree] {
  --rd-base: var(--dsw-alias-bg-layer-1, #fff);
  --rd-ink: var(--dsw-alias-label-primary, #152334);
  --rd-muted: var(--dsw-alias-label-secondary, #616e80);
  --rd-line: var(--dsw-alias-border-l2, #dae0e7);
  --rd-bg: #f5f7fa; --rd-highlight: #e3edfc; --rd-blue: #245bb6; --rd-warn: #a74c19;
  color:var(--rd-ink);font-family:inherit;font-size:14px;line-height:1.5;
}
[data-dsh-session-desk]{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden;background:var(--rd-base);padding-top:var(--dsh-frame-top-clearance,0px)}
:is([data-dsh-session-desk],[data-dsh-session-tree]) *{box-sizing:border-box;min-width:0}
:is([data-dsh-session-desk],[data-dsh-session-tree]) :is(button,select,textarea){font:inherit;color:inherit;outline-offset:2px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button{padding:6px 10px;border:0;border-radius:8px;cursor:pointer;background:transparent;white-space:nowrap}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:disabled{opacity:.55;cursor:default}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button[aria-pressed=true]{font-weight:550;background:var(--rd-highlight);color:var(--rd-blue)}
[data-dsh-session-desk] button.rdPrimary{background:#2463c9;color:white;font-weight:600;padding:6px 17px}
[data-dsh-session-desk] button.rdPrimary:enabled:hover{background:#2253ac}
:is([data-dsh-session-desk],[data-dsh-session-tree]) select{background:var(--rd-base);width:100%;border:1px solid var(--rd-line);border-radius:8px;padding:6px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) p{color:var(--rd-muted);margin:5px 0;font-size:13px;overflow-wrap:anywhere}
[data-dsh-session-desk] small{color:var(--rd-muted);font-size:12px}
.rdTop,.rdTabs,.rdItem,.rdPaneTop,.rdComposeBar,.rdCategory,.rdBrowseToggle{display:flex;align-items:center;gap:7px}
.rdTop{padding:8px 14px;min-height:52px;border-bottom:1px solid var(--rd-line);flex-shrink:0;-webkit-app-region:drag}
.rdTop button,.rdTabs{-webkit-app-region:no-drag}
.rdTop button.rdClose,.rdPaneTop button{font-size:20px;line-height:1;padding:6px 9px;color:var(--rd-muted)}
.rdTop>[data-desk-settings]{flex-shrink:0;font-size:13px}
.rdBody,.rdPanes{display:flex;min-height:0;flex:1}
.rdNav,.rdMain,.rdPane,.rdGroup{display:flex;flex-direction:column;min-height:0}
.rdMain,.rdPane{flex:1}
.rdNav{width:clamp(214px,21vw,270px);background:var(--rd-bg);border-right:1px solid var(--rd-line);padding:12px;overflow:auto}
.rdTree{padding:4px 0 6px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}

.rdTree .rdCategory{display:flex;align-items:center;font-size:12px;line-height:17px;width:100%;color:var(--rd-muted);padding:6px 8px}
.rdCategory span{margin-left:auto;font-variant-numeric:tabular-nums}
.rdCategory[aria-expanded=true] .rdCaret{transform:rotate(45deg) translateY(-1px)}
.rdCaret{height:5px;width:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);margin:0 4px 0 1px}
.rdTree .rdItem{width:100%;text-align:left;font-size:13px;padding:5px 8px}
.rdTree .rdItem svg{flex-shrink:0}
.rdTree .rdShortcut{color:var(--rd-muted);padding-left:30px;font-size:12px}
.rdItem span,.rdPaneTop>div>div,.rdPaneTop strong,.rdComposeBar small,.rdTabs button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdDot,.rdPaneTop button,.rdComposeBar button{margin-left:auto;flex-shrink:0}
.rdDot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#18a379}
.rdItem:disabled .rdDot{background:var(--rd-muted)}
.rdGroup{margin:3px 0 6px 15px;padding:3px 1px 2px 10px;border-left:1px solid var(--rd-line);gap:3px;font-size:13px}
.rdGroup>.rdLabel{display:none}
.rdGroup .rdNew{color:var(--rd-blue);text-align:left;padding:5px 7px}
.rdTree .rdError{font-size:12px;padding:5px}
.rdTabs{overflow:auto;flex:1;scrollbar-width:thin;font-size:13px}
.rdTabs button{max-width:212px;flex-shrink:0}
.rdEmpty{margin:auto;text-align:center;padding:25px;max-width:480px}
.rdEmpty strong{font-size:18px;display:block;margin-bottom:12px}
.rdEmpty+.rdPanes,.rdBody[hidden],.rdPane[hidden]{display:none}
.rdNative{display:flex;flex:1;position:relative;min-height:0}
.rdNative iframe{display:block;flex:1;width:100%;height:100%;border:0}
.rdPane .rdNativeTop{padding:2px 6px 2px 14px;border-bottom:1px solid var(--rd-line);font-size:13px}
.rdNativeTop .rdMarker{display:inline-block;vertical-align:1px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor;color:var(--rm-light,var(--rd-blue))}
.rdPane[data-expanded]{position:fixed;inset:var(--dsh-frame-top-clearance,0px) 0 0;z-index:1050;background:var(--rd-base)}
.rdNativeTop button+button{margin-left:0}
.rdNativeTop .rdExpand{display:inline-flex;align-items:center;justify-content:center}
.rdNativeTop>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rdWait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--rd-base);padding:12px;text-align:center}
.rdPane+.rdPane{border-left:1px solid var(--rd-line)}
.rdPaneTop{padding:14px 18px}
.rdPaneTop>div>div{font-size:12px;color:var(--rd-muted)}
.rdPaneTop strong{display:block;color:var(--rd-blue);font-size:15px}
.rdLog{flex:1;overflow:auto;padding:12px 20px 20px;overscroll-behavior:contain;user-select:text}
.rdMessage{padding:0 0 22px;overflow-wrap:anywhere}
.rdMessage small{display:block;margin-bottom:4px}
.rdMessage>div{white-space:pre-wrap}
.rdMine{text-align:right}
.rdMine>div{display:inline-block;max-width:93%;background:var(--rd-bg);padding:9px 14px;text-align:left;border-radius:14px}
.rdCompose{margin:0 14px 14px;padding:10px 12px;border:1px solid var(--rd-line);border-radius:14px}
.rdCompose:focus-within{border-color:var(--rd-blue)}
.rdCompose textarea{display:block;border:0;background:transparent;width:100%;resize:vertical;max-height:28vh;outline:none}
.rdComposeBar{margin-top:7px}
.rdError{color:var(--rd-warn);font-size:13px;padding:8px;overflow-wrap:anywhere}
.rdPreferences{margin:0 auto;width:min(760px,100%);overflow:auto;padding:22px 18px}
.rdPreferences h2{font-size:18px;margin:0 0 8px}
body[data-ds-dark-theme] :is([data-dsh-session-desk],[data-dsh-session-tree]){
   --rd-base:var(--dsw-alias-bg-layer-1,#171a21);--rd-ink:var(--dsw-alias-label-primary,#eee);
   --rd-muted:var(--dsw-alias-label-secondary,#a0aab8);--rd-line:var(--dsw-alias-border-l2,#373d47);
   --rd-bg:#232830;--rd-highlight:#253d5a;--rd-blue:#91c6ff;--rd-warn:#ffb389;color-scheme:dark
}
.rdCompact,.rdMarker{display:none}
.rdTree .rdGlyph{display:flex;flex:none}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){
 [data-dsh-session-desk]{max-height:var(--rd-available-height,100dvh);padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px)}
 [data-dsh-session-desk] button{min-height:44px;touch-action:manipulation}
 [data-dsh-session-desk] :is(select,textarea){font-size:16px}
 [data-dsh-session-desk] select{min-height:44px}
 .rdTop{padding:3px 7px;gap:4px;min-height:50px}
 .rdTop .rdTabs{display:none}
 .rdTop button.rdClose,.rdPaneTop button{width:44px;flex:none}
 .rdTop .rdBrowseToggle,.rdTop>[data-desk-settings]{padding:4px 7px;font-size:13px;gap:4px}
 .rdCompact{display:flex;flex:1;justify-content:center}
 .rdCompact label{position:relative;display:flex;align-items:center;justify-content:center;min-height:44px;gap:3px;font-size:13px;font-weight:550;white-space:nowrap}
 .rdCompact select{position:absolute;inset:0;opacity:0;cursor:pointer;height:100%}
 .rdCompact label:focus-within{outline:2px solid var(--rd-blue);border-radius:6px}
 .rdBody.rdBrowse .rdNav{width:100%;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));border:none;overflow:hidden}
 .rdBody.rdBrowse .rdMain,.rdPane:not([data-focused]){display:none}
 .rdTree{overflow-y:auto;overflow-x:hidden;flex:1}
 .rdTree .rdCategory{font-size:13px}
 .rdTree .rdItem{font-size:15px;gap:10px}
 .rdTree .rdGroup{gap:5px}
 .rdTree .rdGlyph,.rdMarker{color:var(--rm-light,var(--rd-blue))}
 body[data-ds-dark-theme] :is(.rdTree .rdGlyph,.rdMarker){color:var(--rm-dark,var(--rd-blue))}
 .rdMarker{display:inline-block;vertical-align:2px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor}
 .rdPaneTop{padding:6px 5px 7px 15px;border-bottom:1px solid var(--rd-line)}
 .rdPaneTop strong{color:var(--rd-ink)}
 .rdLog{padding:15px 14px;overflow-wrap:anywhere;line-height:1.6;font-size:15px}
 .rdMessage{padding-bottom:17px}
 .rdCompose{margin:5px 10px max(10px,env(safe-area-inset-bottom,0px));padding:7px 7px 7px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:5px}
 /* DSH's fixed 34px diagnostics launcher sits 16px from the right edge. */
 body:has(button[aria-label*="Host CPU"]) .rdCompose{margin-right:58px}
 .rdCompose .rdError{grid-column:1/-1;max-height:64px;overflow:auto}
 .rdCompose textarea{font-size:16px;height:68px;line-height:22px;resize:none;padding:4px 0;overflow:auto}
 .rdComposeBar{margin:0}
 .rdComposeBar small{display:none}
 .rdPreferences{min-height:0;padding:14px 14px calc(20px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
}
@media (max-height:500px) and (max-width:1023px){
 .rdPaneTop{padding-block:0}
 .rdCompose textarea{height:44px}
 .rdCompose{padding-block:3px;margin-block:2px max(4px,env(safe-area-inset-bottom,0px))}
}
@media (max-width:375px){.rdTop .rdBrowseToggle svg,.rdTop .rdCountLabel{display:none}}
`;

// client/session-bookmarks.js
var valid = (id) => typeof id === "string" && /^[A-Za-z0-9_.-]{1,256}$/.test(id);
var route = (p) => p && valid(p.target) && valid(p.workspaceId) && valid(p.sessionId) ? { target: p.target, workspaceId: p.workspaceId, sessionId: p.sessionId } : null;
function bookmarkKey(relayOrigin, self) {
  try {
    const url = new URL(relayOrigin);
    if (!valid(self) || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return "dsh-relay.positions.v1." + JSON.stringify([url.origin, self]);
  } catch {
    return null;
  }
}
function capture(state) {
  const panes = state.visible.slice(0, 2).map((key) => state.panes.find((p) => p.key === key)).filter((p) => route(p) && !p.retired && p.blocked !== "SESSION_NOT_FOUND");
  return panes.length ? { entries: panes.map(route), focus: Math.max(0, panes.findIndex((p) => p.key === state.focused)) } : null;
}
function loadPosition(key, storage) {
  if (!key) return null;
  try {
    const raw = (storage || window.localStorage).getItem(key);
    if (!raw || raw.length > 2048) return null;
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.entries) || ![1, 2].includes(value.entries.length)) return null;
    const entries = value.entries.map(route);
    if (entries.some((e) => !e) || new Set(entries.map((e) => JSON.stringify(e))).size !== entries.length) return null;
    return { entries, focus: value.focus === 1 && entries.length === 2 ? 1 : 0 };
  } catch {
    return null;
  }
}
function savePosition(key, value, storage) {
  if (!key) return;
  try {
    const store = storage || window.localStorage;
    if (!value) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ entries: value.entries.slice(0, 2).map(route), focus: value.focus === 1 ? 1 : 0 }));
  } catch {
  }
}
function resolvePosition(position, index, self) {
  if (!position || index.loading || index.error || index.devices?.self !== self || !index.devices.instance) return null;
  const entries = [];
  for (const item of position.entries) {
    const group2 = index.groups.find((g) => g.peer.id === item.target);
    if (!group2 || group2.error || group2.loading || !group2.peer.online || !group2.peer.capable || !group2.peer.instance || !group2.workspaces.some((w) => w.id === item.workspaceId)) return null;
    entries.push({ ...item, instance: group2.peer.instance });
  }
  return { self, instance: index.devices.instance, entries, focus: position.focus };
}

// client/workspace-list.jsx
var preference = "dsh-relay.session-list.mode";
function preferredMode(scope) {
  try {
    const mode = window.localStorage.getItem(scope ? scope + ".mode" : preference);
    if (mode === "flat" || mode === "machines") return mode;
  } catch {
  }
  return "native";
}
function DeviceTip({ anchor, name: name2, dismiss, touch }) {
  const bubble = React4.useRef(null);
  function position() {
    const rect = anchor.getBoundingClientRect();
    const el = bubble.current;
    const { width, height } = el.getBoundingClientRect();
    if (touch) {
      el.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width)) + "px";
      el.style.top = (rect.top > height + 14 ? rect.top - height - 6 : rect.bottom + 6) + "px";
      return;
    }
    const left = rect.right + 10 + width <= window.innerWidth - 8 ? rect.right + 10 : rect.left - width - 10;
    el.style.left = Math.max(8, left) + "px";
    el.style.top = Math.max(8, Math.min(rect.top + (rect.height - height) / 2, window.innerHeight - height - 8)) + "px";
  }
  React4.useLayoutEffect(position);
  React4.useEffect(() => {
    const hide = () => dismiss(null);
    const key = (e) => {
      if (e.key === "Escape" || e.key === "Tab") hide();
    };
    const outside = (e) => {
      if (!anchor.contains(e.target)) hide();
    };
    const focus = (e) => {
      if (!e.target.contains(anchor)) hide();
    };
    const scroll = () => {
      const list = anchor.closest("[data-sidebar-list-area]");
      if (touch || !list || !anchor.closest(":focus-visible")) return hide();
      const box = list.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
      if (rect.bottom <= box.top || rect.top >= box.bottom) return hide();
      position();
    };
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("keydown", key);
    const pointer = touch ? "pointerdown" : "pointermove";
    document.addEventListener(pointer, outside, true);
    document.addEventListener("focusin", focus);
    return () => {
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("keydown", key);
      document.removeEventListener(pointer, outside, true);
      document.removeEventListener("focusin", focus);
    };
  }, [anchor, dismiss, touch]);
  return (0, import_react_dom2.createPortal)(/* @__PURE__ */ React4.createElement("span", { "data-rm-tooltip": "", role: "tooltip", ref: bubble, dir: "auto" }, name2), document.body);
}
function SessionRow({ row, title, name: name2, flat, selected, open, color, touch }) {
  const [anchor, setAnchor] = React4.useState(null);
  const icon = React4.useRef(null);
  const peer = row.peer;
  const hide = () => setAnchor(null);
  const route2 = { "data-desk-session": row.id, "data-session-machine": peer.id };
  const label = flat ? title + " \xB7 " + name2 : void 0;
  const caption = /* @__PURE__ */ React4.createElement("span", { className: "rmTitle" }, title);
  const glyph = flat && (peer.local ? /* @__PURE__ */ React4.createElement(Computer, { size: 15 }) : /* @__PURE__ */ React4.createElement(
    "svg",
    {
      width: "15",
      height: "15",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true"
    },
    /* @__PURE__ */ React4.createElement("path", { d: "M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.4 9.3 5 5 0 0 0 7 19Z" })
  ));
  if (flat && touch) return /* @__PURE__ */ React4.createElement("div", { className: "rmRow", ...route2, "data-selected": selected || void 0 }, /* @__PURE__ */ React4.createElement(
    "button",
    {
      type: "button",
      className: "rmOpen",
      "aria-pressed": selected,
      "aria-label": label,
      onClick: () => open(row)
    },
    caption
  ), /* @__PURE__ */ React4.createElement(
    "button",
    {
      type: "button",
      className: "rmDevice",
      "data-kind": peer.local ? "local" : "remote",
      style: color,
      "aria-label": name2,
      "aria-expanded": !!anchor,
      onBlur: hide,
      onClick: (e) => setAnchor(anchor ? null : e.currentTarget)
    },
    glyph
  ), anchor && /* @__PURE__ */ React4.createElement(DeviceTip, { touch: true, anchor, name: name2, dismiss: setAnchor }));
  return /* @__PURE__ */ React4.createElement(
    "button",
    {
      type: "button",
      className: "rmRow",
      ...route2,
      "aria-pressed": selected,
      "aria-label": label,
      title: [name2, row.workspaceName, title].filter(Boolean).join(" / "),
      onFocus: (e) => {
        if (flat && e.currentTarget.matches(":focus-visible")) setAnchor(icon.current);
      },
      onBlur: hide,
      onClick: () => {
        hide();
        open(row);
      }
    },
    caption,
    flat && /* @__PURE__ */ React4.createElement(
      "span",
      {
        className: "rmDevice",
        style: color,
        "data-kind": peer.local ? "local" : "remote",
        ref: icon,
        "aria-hidden": "true",
        title: "",
        onPointerLeave: hide,
        onPointerMove: (e) => {
          if (!anchor && e.pointerType !== "touch") setAnchor(e.currentTarget);
        }
      },
      glyph
    ),
    flat && anchor && /* @__PURE__ */ React4.createElement(DeviceTip, { anchor, name: name2, dismiss: setAnchor })
  );
}
function WorkspaceList({ desk, index, t, busy, onOpen, onLocal, onLocalNew, self, relayOrigin, renderUpdate }) {
  const text = t?.("localeTag") === "en" ? (_, en2) => en2 : (zh2) => zh2;
  const label = text("\u4F1A\u8BDD\u5C55\u793A\u65B9\u5F0F", "Session list view");
  const button = React4.useRef(null);
  const [area, setArea] = React4.useState(null);
  const scope = bookmarkKey(relayOrigin, self);
  const [viewMode, setMode] = React4.useState(() => ({ scope, mode: preferredMode(scope) }));
  const mode = viewMode.scope === scope ? viewMode.mode : preferredMode(scope);
  const startup = React4.useRef({ scope, position: null, initialized: false });
  const [status, setStatus] = React4.useState("");
  const [folded, fold] = React4.useState({});
  const [creating, setCreating] = React4.useState("");
  const [depth, setDepth] = React4.useState({});
  const [limit, setLimit] = React4.useState(80);
  const snap = React4.useSyncExternalStore(index.subscribe, index.get);
  const state = React4.useSyncExternalStore(desk.subscribe, desk.get);
  const active = !!area && mode !== "native";
  React4.useEffect(() => {
    const header = button.current?.closest("[data-sidebar-workspace-header]");
    const region = header?.parentElement?.querySelector(":scope > [data-sidebar-list-area]");
    if (region && region.parentElement === header.parentElement) setArea(region);
  }, []);
  React4.useEffect(() => {
    const view = window.matchMedia("(min-width: 1024px), (min-width: 901px) and (pointer: fine)");
    const sync = () => desk.sidebar(active && view.matches);
    sync();
    view.addEventListener("change", sync);
    return () => {
      view.removeEventListener("change", sync);
      desk.sidebar(false);
    };
  }, [active, desk]);
  React4.useEffect(() => {
    if (!scope || !active) return;
    if (!startup.current.initialized && startup.current.scope === scope) {
      startup.current = { scope, initialized: true, position: loadPosition(scope) };
    }
    let previous = null;
    const save = () => {
      const s = desk.get();
      if (!s.inView || s.preview || s.preferences || s.devices?.self !== self) return;
      const position = capture(s);
      const encoded = JSON.stringify(position);
      if (encoded === previous || !position && (!previous || s.panes.length)) return;
      previous = encoded;
      startup.current.position = null;
      savePosition(scope, position);
    };
    save();
    const off = desk.subscribe(save);
    const cancel = (event) => {
      if (!event.target?.closest?.("[data-relay-index]")) startup.current.position = null;
    };
    document.addEventListener("pointerdown", cancel, true);
    document.addEventListener("keydown", cancel, true);
    return () => {
      off();
      document.removeEventListener("pointerdown", cancel, true);
      document.removeEventListener("keydown", cancel, true);
    };
  }, [active, desk, scope, self]);
  React4.useEffect(() => {
    const start = startup.current;
    if (!active || !scope || start.scope !== scope || !start.position) return;
    if (state.inView || state.panes.length) {
      start.position = null;
      return;
    }
    const resume = resolvePosition(start.position, snap, self);
    if (resume && !document.hidden) {
      start.position = null;
      onOpen("", false, null, resume);
    }
  }, [active, scope, snap, self, state.inView, state.panes.length, onOpen]);
  const openIds = state.panes.map((p) => p.sessionId || "").join("/");
  React4.useEffect(() => {
    if (!active) return;
    let stopped = false, timer;
    const refresh = async () => {
      clearTimeout(timer);
      if (!document.hidden) await index.refresh();
      if (!stopped) timer = setTimeout(refresh, 9e3);
    };
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      index.clear();
    };
  }, [active, index, self]);
  React4.useEffect(() => {
    if (!active || !openIds) return;
    const timer = setTimeout(() => index.refresh(), 600);
    return () => clearTimeout(timer);
  }, [openIds, active, index]);
  function choose(value) {
    if (value === "native") startup.current = { scope, initialized: true, position: null };
    setMode({ scope, mode: value });
    setLimit(80);
    setStatus("");
    setCreating("");
    if (area) area.scrollTop = 0;
    try {
      window.localStorage.setItem(scope ? scope + ".mode" : preference, value);
    } catch {
    }
  }
  const toggle = () => {
    if (!area) return onOpen();
    choose(active ? "native" : "machines");
  };
  const alert = text("\u4F1A\u8BDD\u6682\u4E0D\u53EF\u7528\uFF0C\u8BF7\u5237\u65B0\u5217\u8868\u3002", "Session unavailable. Refresh the list.");
  const open = async (row) => {
    startup.current.position = null;
    setStatus("");
    try {
      if (row.peer.local && !state.inView) {
        if (row.id) onLocal(row.id);
        else await onLocalNew(row.workspaceId);
      } else {
        onOpen("", false, { id: row.id, workspaceId: row.workspaceId, peer: { id: row.peer.id, instance: row.peer.instance } });
      }
    } catch {
      setStatus(alert);
    }
  };
  const machine = (p) => p.name || p.id;
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  const colors = deviceColors((snap.groups || []).map((g) => g.peer));
  const rowButton = (row, flat) => {
    const title = row.title || text("\u672A\u547D\u540D\u4F1A\u8BDD", "Untitled");
    const peer = row.peer;
    const selected = state.inView && state.panes.some((p) => state.visible.includes(p.key) && p.target === peer.id && p.instance === peer.instance && p.sessionId === row.id && p.workspaceId === row.workspaceId);
    return /* @__PURE__ */ React4.createElement(
      SessionRow,
      {
        key: JSON.stringify([peer.id, row.workspaceId, row.id]),
        row,
        touch,
        color: colors.get(peer.id),
        title,
        name: machine(peer),
        flat,
        selected,
        open
      }
    );
  };
  const more = (g) => g.next && /* @__PURE__ */ React4.createElement(
    "button",
    {
      key: g.peer.id,
      className: "rmMore",
      disabled: g.loading,
      onClick: () => index.more(g.peer.id)
    },
    text("\u52A0\u8F7D\u66F4\u591A", "Load more"),
    " \xB7 ",
    machine(g.peer)
  );
  const info = (g) => !g.peer.online ? text("\u79BB\u7EBF", "Offline") : !g.peer.capable ? text("\u9700\u5347\u7EA7", "Update") : g.error === "DENIED" ? g.peer.mutual ? text("\u5BF9\u65B9\u5DF2\u9650\u5236", "Restricted") : text("\u672A\u8FDE\u63A5", "Not connected") : g.error ? text("\u91CD\u8BD5", "Retry") : "";
  const rank = (p) => p.local ? 0 : !p.online ? 3 : !p.capable ? 2 : 1;
  const groups = [...snap.groups || []].sort((a, b) => rank(a.peer) - rank(b.peer));
  const rows = snap.rows || [];
  const updates = (peer) => !peer.local && peer.online && renderUpdate?.(peer);
  const canPair = (peer) => !peer.local && peer.online && peer.pairing === true && peer.mutual !== true;
  const connect = (peer) => canPair(peer) && /* @__PURE__ */ React4.createElement("button", { type: "button", className: "rmConnect", "data-rm-connect": peer.id, onClick: () => onOpen(peer.id, true) }, text("\u8FDE\u63A5", "Connect"));
  const hint = text("\u5C1A\u672A\u8FDE\u63A5\uFF0C\u8BF7\u5728\u8BBE\u5907\u7BA1\u7406\u4E2D\u8F93\u5165\u8BBE\u5907\u7801\u3002", "Enter the device code under Device management to connect.");
  const action = /* @__PURE__ */ React4.createElement(
    "button",
    {
      type: "button",
      ref: button,
      disabled: !!busy,
      title: label,
      "aria-label": label,
      "aria-expanded": active,
      "aria-pressed": active,
      "data-dsh-device-icon": "",
      onClick: toggle,
      style: active ? { color: "var(--dsw-alias-brand-primary,#457edf)" } : void 0
    },
    /* @__PURE__ */ React4.createElement(Computer, null)
  );
  if (!active) return action;
  return /* @__PURE__ */ React4.createElement(React4.Fragment, null, action, (0, import_react_dom2.createPortal)(/* @__PURE__ */ React4.createElement("div", { "data-relay-index": mode }, /* @__PURE__ */ React4.createElement("style", null, css3), /* @__PURE__ */ React4.createElement("div", { className: "rmModes" }, /* @__PURE__ */ React4.createElement("div", { role: "group", "aria-label": label }, /* @__PURE__ */ React4.createElement("button", { "data-rm-mode": "flat", "aria-pressed": mode === "flat", onClick: () => choose("flat") }, text("\u5E73\u94FA", "Flat")), /* @__PURE__ */ React4.createElement("button", { "data-rm-mode": "machines", "aria-pressed": mode === "machines", onClick: () => choose("machines") }, text("\u6309\u673A\u5668", "By device"))), /* @__PURE__ */ React4.createElement("button", { className: "rmSettings", "data-rm-settings": "", onClick: () => onOpen("", true) }, text("\u8BBE\u5907\u7BA1\u7406", "Device management"))), status && /* @__PURE__ */ React4.createElement("div", { role: "alert" }, status), snap.error && /* @__PURE__ */ React4.createElement("button", { className: "rmMore", onClick: () => index.refresh() }, text("\u91CD\u65B0\u8FDE\u63A5", "Reconnect")), !groups.length && !snap.error && /* @__PURE__ */ React4.createElement("p", null, text("\u8BFB\u53D6\u4F1A\u8BDD\u2026", "Loading\u2026")), mode === "flat" ? /* @__PURE__ */ React4.createElement(React4.Fragment, null, groups.map((g) => {
    const action2 = !g.peer.maintenance && updates(g.peer), pair = connect(g.peer);
    return action2 || pair ? /* @__PURE__ */ React4.createElement("div", { key: g.peer.id, className: "rmHeading" }, /* @__PURE__ */ React4.createElement("span", { style: { flex: 1 } }, machine(g.peer)), pair, action2) : null;
  }), rows.slice(0, limit).map((r) => rowButton(r, true)), limit < rows.length ? /* @__PURE__ */ React4.createElement("button", { className: "rmMore", onClick: () => setLimit(limit + 80) }, text("\u663E\u793A\u66F4\u591A", "Show more")) : groups.map(more), !rows.length && !snap.loading && /* @__PURE__ */ React4.createElement("p", null, text("\u6682\u65E0\u53EF\u89C1\u4F1A\u8BDD", "No sessions available")), groups.some((g) => g.error === "DENIED" && !g.peer.mutual) && /* @__PURE__ */ React4.createElement("p", null, hint)) : groups.map((g) => {
    const peer = g.peer, name2 = machine(peer), msg = info(g);
    const expanded = folded[peer.id] === void 0 ? !msg : !folded[peer.id];
    const count = depth[peer.id] || 6;
    const ready = peer.online && peer.capable && !canPair(peer) && !g.error;
    const newChat = (w) => {
      setCreating("");
      void open({ peer, workspaceId: w.id, workspaceName: w.name });
    };
    return /* @__PURE__ */ React4.createElement("section", { className: "rmMachine", key: peer.id, "data-rm-host": peer.id }, /* @__PURE__ */ React4.createElement("div", { className: "rmHeading" }, /* @__PURE__ */ React4.createElement(
      "button",
      {
        className: "rmFold",
        "data-desk-device": peer.id,
        title: peer.id,
        "aria-expanded": expanded,
        onClick: () => fold({ ...folded, [peer.id]: expanded })
      },
      /* @__PURE__ */ React4.createElement("i", null),
      /* @__PURE__ */ React4.createElement("span", { className: "rmGlyph", style: colors.get(peer.id) }, /* @__PURE__ */ React4.createElement(Computer, { size: 14 })),
      /* @__PURE__ */ React4.createElement("span", null, name2),
      msg ? !canPair(peer) && (peer.capable || !peer.online || !renderUpdate) && msg.trim() && /* @__PURE__ */ React4.createElement("small", null, msg) : /* @__PURE__ */ React4.createElement("small", null, peer.local ? text("\u672C\u673A", "Local") : "")
    ), connect(peer), updates(peer), ready && g.workspaces?.length > 0 && /* @__PURE__ */ React4.createElement(
      "button",
      {
        "data-desk-new": peer.id,
        className: "rmPlus",
        "aria-label": text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + name2,
        title: text("\u65B0\u4F1A\u8BDD \xB7 ", "New chat \xB7 ") + name2,
        onClick: () => {
          if (g.workspaces.length === 1) {
            newChat(g.workspaces[0]);
            return;
          }
          fold({ ...folded, [peer.id]: false });
          setCreating(creating === peer.id ? "" : peer.id);
        }
      },
      "\uFF0B"
    )), expanded && /* @__PURE__ */ React4.createElement("div", { className: "rmChildren" }, creating === peer.id && ready && /* @__PURE__ */ React4.createElement(
      "select",
      {
        "aria-label": text("\u9009\u62E9\u5DE5\u4F5C\u533A", "Choose workspace"),
        value: "",
        onChange: (e) => {
          const w = g.workspaces.find((w2) => w2.id === e.target.value);
          if (w) newChat(w);
        }
      },
      /* @__PURE__ */ React4.createElement("option", { value: "" }, text("\u9009\u62E9\u5DE5\u4F5C\u533A", "Choose workspace")),
      g.workspaces.map((w) => /* @__PURE__ */ React4.createElement("option", { key: w.id, value: w.id }, w.name || w.id))
    ), msg && /* @__PURE__ */ React4.createElement("p", null, g.error === "DENIED" && !g.peer.mutual ? hint : msg), g.error && peer.online && peer.capable && /* @__PURE__ */ React4.createElement("button", { className: "rmMore", onClick: () => index.refresh() }, text("\u91CD\u65B0\u68C0\u67E5", "Check again")), ready && !g.rows?.length && /* @__PURE__ */ React4.createElement("p", null, g.loading ? text("\u8BFB\u53D6\u4E2D\u2026", "Loading\u2026") : text("\u6682\u65E0\u4F1A\u8BDD", "No sessions")), ready && g.rows?.slice(0, count).map((r) => rowButton(r, false)), ready && (g.rows.length > count ? /* @__PURE__ */ React4.createElement("button", { className: "rmMore", onClick: () => setDepth({ ...depth, [peer.id]: count + 50 }) }, text("\u663E\u793A\u66F4\u591A", "Show more")) : more(g))));
  })), area));
}
var css3 = `
/* Search temporarily restores native results. No host nodes are moved. */
[data-sidebar-workspace-header]:not(:has(input[tabindex="0"])) ~ [data-sidebar-list-area]:has(> [data-relay-index]) > :not([data-relay-index]) {display:none!important}
[data-sidebar-workspace-header]:has(input[tabindex="0"]) ~ [data-sidebar-list-area] > [data-relay-index]{display:none}
[data-relay-index]{--ink:var(--dsw-alias-label-primary,#26292d);--muted:var(--dsw-alias-label-secondary,#727781);--hover:var(--dsw-alias-interactive-bg-hover,#8881);--accent:var(--dsw-alias-brand-primary,#4277d5);color:var(--ink);font:inherit;font-size:13px;min-width:0;padding:1px 0 6px}
[data-relay-index] *{box-sizing:border-box;min-width:0}
[data-relay-index] button{background:transparent;color:inherit;border:none;cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;min-height:29px;font:inherit;text-align:left;padding:4px 7px;border-radius:7px}
[data-relay-index] button:hover{background:var(--hover)}
[data-relay-index] button:disabled{opacity:.5;cursor:default}
[data-relay-index] .rmModes,.rmModes>div,.rmHeading{display:flex;align-items:center;gap:3px}
[data-relay-index] .rmModes{justify-content:space-between;padding:0 3px 5px 5px}
[data-relay-index] .rmModes>div{background:var(--hover);padding:2px;border-radius:8px}
[data-relay-index] .rmModes button{color:var(--muted);font-size:12px;min-height:24px;padding:2px 8px}
[data-relay-index] .rmModes button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 3px #0001;color:var(--ink)}
[data-relay-index] .rmHeading{margin-top:4px}
[data-relay-index] .rmFold{flex:1;font-weight:500}
[data-relay-index] span,[data-relay-index] small{overflow:hidden;text-overflow:ellipsis}
[data-relay-index] small{font-size:11px;color:var(--muted);margin-left:auto;flex:none;max-width:42%;text-overflow:ellipsis}
[data-relay-index] svg{flex:none;color:var(--muted)}
[data-relay-index] .rmFold i{flex:none;width:5px;height:5px;transform:rotate(-45deg);border:solid var(--muted);border-width:0 1px 1px 0;margin:0 4px 0 2px}
[data-relay-index] .rmFold[aria-expanded=true] i{transform:rotate(45deg)}
[data-relay-index] .rmConnect{font-size:12px;padding:2px 5px;color:var(--accent);flex:none}
[data-relay-index] .rmPlus{color:var(--muted);font-size:16px;padding:1px 6px}
[data-relay-index] .rmChildren{border-left:1px solid var(--dsw-alias-border-l2,#8883);margin-left:13px;padding-left:8px}
[data-relay-index] .rmRow{width:100%;padding:6px 8px}
[data-relay-index] .rmRow[aria-pressed=true]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmDevice{display:grid;place-items:center;margin-left:auto;flex:0 0 18px;height:18px}
[data-relay-index] .rmGlyph{display:flex;flex:none}
[data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-light);stroke-width:1.9}
body[data-ds-dark-theme] [data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-dark)}
[data-relay-index] div.rmRow{display:flex;align-items:center;padding:0;border-radius:8px}
[data-relay-index] div.rmRow[data-selected]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmOpen{flex:1;min-height:44px;padding:7px 4px 7px 8px;overflow:hidden}
[data-relay-index] button.rmDevice{flex-basis:44px;height:44px;padding:0}
[data-relay-index] button.rmDevice[aria-expanded=true]{background:var(--hover)}
[data-relay-index] button.rmDevice svg{width:18px;height:18px}
[data-relay-index] select{background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit;border:1px solid var(--dsw-alias-border-l2,#aaa);border-radius:6px;padding:4px;width:100%}
@media(pointer:coarse){
 [data-relay-index]{font-size:14px;padding-bottom:env(safe-area-inset-bottom,0px)}
 [data-relay-index] button,[data-relay-index] .rmModes button,[data-relay-index] .rmHeading button{min-height:44px;touch-action:manipulation}
 [data-relay-index] .rmModes{gap:2px;padding:0 0 5px;flex-wrap:wrap}
 [data-relay-index] .rmModes button{font-size:13px;padding:4px 7px;min-width:44px;justify-content:center}
 [data-relay-index] .rmModes>div{padding:0}
 [data-relay-index] .rmHeading{gap:0}
 [data-relay-index] .rmHeading :is(.rmPlus,.rmAsk){min-width:44px;justify-content:center}
 [data-relay-index] select{font-size:16px;min-height:44px}
 [data-relay-index] .rmFold{padding-inline:4px}
 [data-relay-index] .rmFold>span:last-of-type{white-space:normal;overflow-wrap:anywhere}
}
[data-rm-tooltip]{position:fixed;z-index:1601;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(320px,100vw - 16px);overflow-wrap:anywhere;padding:3px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#26292d);color:var(--dsw-alias-tooltip-label,#fff);font-size:13px;line-height:20px}
[data-relay-index] p,[data-relay-index] .rmMore,[data-relay-index] [role=alert]{font:inherit;font-size:12px;color:var(--muted);padding:4px 8px;margin:0}
`;

// client/machine-index.js
var PARALLEL = 4;
var MAX_PAGES = 10;
var MAX_ROWS = 2e3;
var latest = (a, b) => b.updatedAt - a.updatedAt;
var empty = () => ({ devices: null, groups: [], rows: [], loading: false, error: null });
var group = (peer, error = null) => ({ peer, workspaces: [], rows: [], next: null, loading: !error, error });
var failure2 = (e) => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : "UNAVAILABLE";
function createMachineIndex(call) {
  let state = empty(), epoch = 0, discovering = false;
  const listeners = /* @__PURE__ */ new Set();
  const cursors = /* @__PURE__ */ new Map();
  function publish(snapshot) {
    state = snapshot;
    for (const listener of listeners) listener();
  }
  function update(devices, groups) {
    publish({
      devices,
      groups,
      rows: groups.flatMap((g) => g.rows).sort(latest),
      loading: groups.some((g) => g.loading),
      error: null
    });
  }
  function replace(item) {
    update(state.devices, state.groups.map((g) => g.peer.id === item.peer.id ? item : g));
  }
  async function load(ticket, item, append) {
    const { peer } = item;
    const route2 = { target: peer.id, instance: peer.instance };
    const local = peer.id === state.devices.self;
    try {
      const catalog = append ? item : local ? state.devices : await call({ op: "catalog", ...route2 });
      if (ticket !== epoch) return;
      const { workspaces } = catalog;
      const all = !local && catalog.all === true;
      if (!local && !all && (workspaces.length !== 1 || !workspaces[0].id)) {
        cursors.delete(peer.id);
        replace(group(peer, "DENIED"));
        return;
      }
      const names = new Map(workspaces.filter((w) => w?.id).map((w) => [w.id, w.name || w.id]));
      if (all && !names.size) {
        cursors.delete(peer.id);
        replace({ ...group(peer), all, loading: false });
        return;
      }
      const request = local ? { op: "localList" } : all ? { op: "list", all: true } : { op: "list", workspaceId: workspaces[0].id };
      const seen = new Set(append ? cursors.get(peer.id) : []);
      const rows = new Map(append ? item.rows.map((r) => [r.id, r]) : []);
      let next = append ? item.next : null;
      const depth = Math.min(MAX_ROWS, item.rows.length);
      do {
        if (next) seen.add(next);
        const result = await call({ ...route2, ...request, page: true, ...next ? { after: next } : {} });
        if (ticket !== epoch) return;
        const page = Array.isArray(result) ? { items: result } : result;
        for (const entry of page.items) {
          const { id, workspaceId, title, updatedAt } = entry;
          if (!id || rows.has(id) || !names.has(workspaceId)) continue;
          rows.set(id, { id, workspaceId, title, updatedAt, peer, workspaceName: names.get(workspaceId) });
          if (rows.size >= MAX_ROWS) break;
        }
        next = typeof page.next === "string" && page.next && !seen.has(page.next) && seen.size + 1 < MAX_PAGES && rows.size < MAX_ROWS ? page.next : null;
      } while (!append && next && rows.size < depth);
      cursors.set(peer.id, seen);
      replace({ peer, workspaces, ...all ? { all } : {}, rows: [...rows.values()].sort(latest), next, loading: false, error: null });
    } catch (e) {
      if (ticket !== epoch) return;
      cursors.delete(peer.id);
      replace(group(peer, failure2(e)));
    }
  }
  async function refresh() {
    const ticket = ++epoch;
    discovering = true;
    publish({ ...state, loading: true, error: null });
    try {
      const devices = await call({ op: "devices" });
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      const sameSource = devices.self === state.devices?.self && devices.instance === state.devices?.instance;
      const old = new Map(sameSource ? state.groups.map((g) => [g.peer.id, g]) : []);
      const groups = devices.peers.map((peer) => {
        if (!peer.online) return group(peer, "OFFLINE");
        if (!peer.capable || !peer.instance) return group(peer, "UNAVAILABLE");
        if (!peer.local && peer.mutual === false) return group(peer, "DENIED");
        const previous = old.get(peer.id);
        return previous && previous.peer.instance === peer.instance ? { ...previous, peer, error: null, loading: true } : group(peer);
      });
      update(devices, groups);
      const pending = groups.filter((g) => g.loading);
      async function worker() {
        while (ticket === epoch && pending.length) await load(ticket, pending.shift(), false);
      }
      await Promise.all(Array.from({ length: Math.min(PARALLEL, pending.length) }, worker));
    } catch (e) {
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      publish({ ...empty(), error: failure2(e) });
    }
  }
  async function more(id) {
    const item = state.groups.find((g) => g.peer.id === id);
    if (discovering || !item?.next || item.loading) return;
    const ticket = epoch;
    replace({ ...item, loading: true });
    await load(ticket, item, true);
  }
  function clear() {
    epoch++;
    discovering = false;
    cursors.clear();
    publish(empty());
  }
  return {
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    refresh,
    more,
    clear
  };
}

// client/native-child.js
var validId = (x) => typeof x === "string" && !!x.trim() && x.length <= 256 && !/[\0-\x1f]/.test(x);
var frameCss = `
html[inert] body {visibility:hidden!important}
/* Span the left and center tracks without disturbing the native right panel. */
html :has(> [data-rightbar-col]) > :has(+ [data-rightbar-col]) {grid-column:1/3!important}
html :has(> [data-rightbar-col]) {--dsh-frame-leading-clearance:0px!important}
html :has(> [data-rightbar-col]) > :is(:first-child,[data-sidebar-mask]+*,[data-shell-leading],[data-side="sidebar"]),
html [data-mobile-nav-fab-mode="open-drawer"],html [data-sidebar-toggle] {display:none!important}
`;
function installNativeChild(ctx, call) {
  if (typeof window === "undefined" || window.parent === window || window.location?.hash !== "#dsh-relay-native=1") return false;
  const { parent, document: doc, location: { origin } } = window;
  try {
    if (!origin || origin === "null" || parent.location.origin !== origin) return false;
  } catch {
    return false;
  }
  doc.documentElement.inert = true;
  ctx.inject(["sessions", "workspaces", "uiSession"], (scope) => {
    scope.effect(() => mount(scope, call, parent, origin, doc), "dsh-relay: native conversation");
  });
  return true;
}
function mount(ctx, call, parent, origin, doc) {
  const { sessions, workspaces, uiWorkspace, uiSession, layout } = ctx;
  const current = uiSession.adapter.current;
  const style = doc.createElement("style");
  style.textContent = frameCss;
  doc.head.append(style);
  let device, request, selected, stopped = false, navigating = false, opened = false, lastTitle;
  const cleanups = [];
  const observer = new window.MutationObserver(check);
  let switching, intentUntil = 0, startupRetry, retries = 0;
  function intent() {
    if (opened) intentUntil = Date.now() + 8e3;
  }
  const timeout = window.setTimeout(() => fail("TIMEOUT"), 25e3);
  const post = (data) => parent.postMessage(data, origin);
  const matches = (d) => d?.self === device.target && d.instance === device.instance;
  function stop() {
    if (stopped) return;
    stopped = true;
    doc.documentElement.inert = true;
    window.clearTimeout(timeout);
    window.clearTimeout(switching);
    window.clearTimeout(startupRetry);
    window.removeEventListener("click", intent, true);
    window.removeEventListener("keydown", intent, true);
    window.removeEventListener("message", receive);
    observer.disconnect();
    for (const dispose of cleanups) dispose();
    style.remove();
  }
  function fail(code) {
    if (stopped) return;
    stop();
    post({ type: "relay-native-error", code, nonce: request?.nonce || "" });
  }
  function receive(event) {
    const data = event.data;
    if (!device || request || event.source !== parent || event.origin !== origin || data?.type !== "relay-native-open" || !validId(data.nonce)) return;
    request = data;
    if (data.target !== device.target || data.instance !== device.instance) return fail("OFFLINE");
    if (!validId(data.workspaceId) || data.sessionId !== void 0 && !validId(data.sessionId)) return fail("INVALID");
    check();
  }
  function check() {
    if (stopped || !request) return;
    const list = sessions.list.getSnapshot();
    const catalog = workspaces.list.getSnapshot();
    if (list.phase !== "ready" || catalog.phase !== "ready") return;
    const ws = catalog.items.find((w) => w.workspaceId === request.workspaceId);
    if (!ws) return fail("WORKSPACE_NOT_FOUND");
    const next = current.getSnapshot().key;
    if (opened && next !== selected) {
      doc.documentElement.inert = true;
      const known = validId(next) && ws.sessionIds.includes(next) && Object.hasOwn(list.byId, next) && !catalog.archivedSessionIds.includes(next);
      if (!switching && Date.now() > intentUntil) return fail("SESSION_NOT_FOUND");
      if (!switching) {
        switching = window.setTimeout(() => fail("SESSION_NOT_FOUND"), 8e3);
        observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-composer-session"] });
      }
      const card2 = doc.querySelector("[data-composer-card][data-composer-session]");
      if (!known || card2?.getAttribute("data-composer-session") !== next) return;
      const previous = selected;
      selected = next;
      lastTitle = list.byId[next].title;
      post({
        type: "relay-native-navigated",
        ...device,
        workspaceId: request.workspaceId,
        nonce: request.nonce,
        previous,
        sessionId: selected,
        title: lastTitle?.slice(0, 200)
      });
    }
    if (switching) {
      window.clearTimeout(switching);
      switching = null;
      observer.disconnect();
      doc.documentElement.inert = false;
      return;
    }
    const id = selected ?? request.sessionId;
    if (id && (!ws.sessionIds.includes(id) || !Object.hasOwn(list.byId, id) || catalog.archivedSessionIds.includes(id))) {
      if (request.sessionId || opened || catalog.archivedSessionIds.includes(id)) fail("SESSION_NOT_FOUND");
      return;
    }
    const title = selected && list.byId[selected]?.title;
    if (opened && typeof title === "string" && title && title !== lastTitle) {
      lastTitle = title;
      post({ type: "relay-native-title", ...device, workspaceId: request.workspaceId, sessionId: selected, nonce: request.nonce, title: title.slice(0, 200) });
    }
    if (!navigating) {
      navigating = true;
      void navigate().catch(() => fail("HOST_UNAVAILABLE"));
      return;
    }
    if (!selected || opened) return;
    const card = doc.querySelector("[data-composer-card][data-composer-session]");
    if (current.getSnapshot().key !== selected || layout.panelInfo.getSnapshot().activePanelId !== null || card?.getAttribute("data-composer-session") !== selected) {
      if (!startupRetry && retries < 4) {
        startupRetry = window.setTimeout(async () => {
          if (stopped || opened) return;
          try {
            const actual = await call({ op: "devices" });
            if (stopped || opened) return;
            if (!matches(actual)) return fail("OFFLINE");
            check();
            if (stopped || opened) return;
            const ws2 = workspaces.list.getSnapshot();
            const rows = sessions.list.getSnapshot();
            if (rows.phase === "ready" && ws2.phase === "ready" && Object.hasOwn(rows.byId, selected) && !ws2.archivedSessionIds.includes(selected) && ws2.items.some((w) => w.workspaceId === request.workspaceId && w.sessionIds.includes(selected))) {
              uiWorkspace.openSession(selected);
            }
            startupRetry = null;
            check();
          } catch {
            fail("HOST_UNAVAILABLE");
          }
        }, [450, 1200, 2400, 4500][retries++]);
      }
      return;
    }
    opened = true;
    window.clearTimeout(startupRetry);
    window.clearTimeout(timeout);
    observer.disconnect();
    doc.documentElement.inert = false;
    post({
      type: "relay-native-opened",
      ...device,
      workspaceId: request.workspaceId,
      sessionId: selected,
      nonce: request.nonce
    });
  }
  async function navigate() {
    let id = request.sessionId;
    if (id) uiWorkspace.openSession(id);
    else await uiWorkspace.openWorkspace(request.workspaceId, (blank) => {
      id = blank;
    });
    if (stopped) return;
    if (!validId(id)) return fail("SESSION_NOT_FOUND");
    const actual = await call({ op: "devices" });
    if (stopped) return;
    if (!matches(actual)) return fail("OFFLINE");
    selected = id;
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-composer-session"] });
    check();
  }
  for (const store of [sessions.list, workspaces.list, current, layout.panelInfo]) cleanups.push(store.subscribe(check));
  window.addEventListener("click", intent, true);
  window.addEventListener("keydown", intent, true);
  window.addEventListener("message", receive);
  void call({ op: "devices" }).then(({ self, instance }) => {
    if (stopped) return;
    if (!validId(self) || !validId(instance)) return fail("OFFLINE");
    device = { target: self, instance };
    post({ type: "relay-native-ready", ...device });
  }).catch(() => fail("HOST_UNAVAILABLE"));
  return stop;
}

// client/settings.jsx
var name = "dsh-relay";
var inject = ["connection", "slots", "locale", "layout", "uiWorkspace"];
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
  desk: "\u591A\u7AEF\u4F1A\u8BDD",
  deskHint: "\u9009\u62E9\u652F\u6301\u591A\u7AEF\u4F1A\u8BDD\u7684\u8BBE\u5907\u53EF\u5728\u6B64\u7A97\u53E3\u5E76\u6392\u7EED\u804A\u3002\u65E7\u7248\u8BBE\u5907\u4EC5\u652F\u6301\u6574\u673A\u8BBF\u95EE\u3002",
  wholeDevice: "\u6574\u673A\u8BBF\u95EE",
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
  currentMachine: "\u5F53\u524D\uFF1A{name}",
  openInBrowser: "\u5C06\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00\u76EE\u6807\u673A\u5668\uFF0C\u5F53\u524D\u7A97\u53E3\u548C\u8349\u7A3F\u4F1A\u4FDD\u7559\u3002",
  noRelayAddress: "\u4E2D\u7EE7\u5730\u5740\u4E0D\u53EF\u7528\uFF0C\u8BF7\u68C0\u67E5 DSH Relay \u8BBE\u7F6E\u3002",
  openFailed: "\u65E0\u6CD5\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u8BF7\u68C0\u67E5\u7CFB\u7EDF\u9ED8\u8BA4\u6D4F\u89C8\u5668\u8BBE\u7F6E\u3002",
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
  desk: "Device sessions",
  deskHint: "Open conversations side by side in this window. Older devices only support full-page access.",
  wholeDevice: "Full page",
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
  currentMachine: "Current: {name}",
  openInBrowser: "Open the selected machine in a browser and keep this window and its draft.",
  noRelayAddress: "Relay address unavailable. Check DSH Relay settings.",
  openFailed: "Could not open a browser. Check your default browser settings.",
  switchHint: "Switching reloads the page and disconnects the current connection; unsent drafts are lost.",
  thisComputer: "This computer",
  remoteHint: "Remote",
  currentVia: "Current: {name} (you are accessing it through the relay)",
  originBadge: "You are accessing {name} (via the dsh-relay relay)",
  localDirect: "Direct connection (not through the relay)",
  offlineBadge: "Offline"
};
var desktopStyles = {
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
var tapTarget = { minWidth: 44, minHeight: 44, maxWidth: "100%", height: "auto", whiteSpace: "normal", padding: "7px 12px" };
var phoneStyles = {
  ...desktopStyles,
  wrap: { ...desktopStyles.wrap, minWidth: 0, maxWidth: "100%", boxSizing: "border-box", overflowWrap: "anywhere" },
  body: { padding: "12px 10px" },
  banner: (color) => ({ ...desktopStyles.banner(color), padding: "12px 10px", flexWrap: "wrap" }),
  grid2: { ...desktopStyles.grid2, gridTemplateColumns: "minmax(0, 1fr)", gap: 8 },
  qr: { ...desktopStyles.qr, maxWidth: "100%", objectFit: "contain", justifySelf: "center" },
  primary: { ...desktopStyles.primary, ...tapTarget, fontSize: 14 },
  mini: { ...desktopStyles.mini, ...tapTarget, fontSize: 13 },
  input: { ...desktopStyles.input, minWidth: 0, maxWidth: "100%", minHeight: 44, fontSize: 16 },
  link: { ...desktopStyles.link, minHeight: 44, display: "inline-flex", alignItems: "center" }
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
  entries: null,
  menuOpen: false,
  anchor: null,
  signature: "",
  desk: null,
  version: 0,
  listeners: /* @__PURE__ */ new Set(),
  snapshot: { entries: null, menuOpen: false, anchor: null, version: 0 }
};
function publishLocation() {
  locationStore.version += 1;
  locationStore.snapshot = {
    entries: locationStore.entries,
    menuOpen: locationStore.menuOpen,
    anchor: locationStore.anchor,
    desk: locationStore.desk,
    version: locationStore.version
  };
  for (const fn of [...locationStore.listeners]) {
    try {
      fn();
    } catch {
    }
  }
}
function locationEntries(status) {
  if (!status) return null;
  const entries = relayLocationEntries(status);
  let origin = null;
  try {
    const url = new URL(status.relayUrl);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) {
      origin = url.origin;
    }
  } catch {
  }
  const viaRelay = !!origin && typeof window !== "undefined" && window.location?.origin === origin;
  const capable = Array.isArray(status.sessionDevices) ? new Set(status.sessionDevices) : null;
  for (const peer of entries.remotes) {
    peer.session = peer.online && !!capable?.has(peer.id);
    peer.selectable = peer.selectable && !!peer.id && (!!origin || peer.session);
  }
  return { ...entries, origin, viaRelay, desk: !!capable };
}
function setLocationStatus(status) {
  const entries = locationEntries(status);
  const signature = entries ? JSON.stringify([entries.origin, entries.self, entries.current.name, entries.desk, entries.remotes.map((r) => [r.id, r.name, r.os, r.online, r.session])]) : "";
  if (signature === locationStore.signature) return;
  locationStore.entries = entries;
  locationStore.signature = signature;
  publishLocation();
}
function setLocationMenu(open, anchor) {
  if (locationStore.menuOpen === open) return;
  locationStore.menuOpen = open;
  locationStore.anchor = anchor ?? null;
  publishLocation();
}
var DEVICE_PANEL = "dsh-relay.sessions";
function openDesk(target = "", preferences = false, entry = null, resume = null) {
  locationStore.desk = { target, preferences, entry, resume };
  locationStore.menuOpen = false;
  locationStore.anchor = null;
  publishLocation();
  locationStore.navigate?.(DEVICE_PANEL);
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
  const entries = locationStore.entries;
  if (!id || !entries?.origin || typeof window === "undefined") return;
  const url = `${entries.origin}/_/?pick=${encodeURIComponent(id)}`;
  if (!entries.viaRelay) {
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      window.alert?.(t("openFailed"));
    }
    return;
  }
  if ((entries.desk || locationStore.desk || composerHasDraft()) && !window.confirm?.(t("switchHint"))) return;
  window.location.assign(url);
}
function compactLayout() {
  return typeof window !== "undefined" && (window.innerWidth <= 680 || window.innerHeight <= 540 && window.matchMedia?.("(pointer: coarse)").matches === true);
}
function watchSize(fn) {
  if (typeof window === "undefined") return () => {
  };
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}
var useCompact = () => (0, import_react.useSyncExternalStore)(watchSize, compactLayout, () => false);
var ellipsis = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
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
  const compact = useCompact();
  if (!entries || !entries.hasRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: { display: "inline-flex", alignItems: "center", minWidth: 0, maxWidth: compact ? "min(48vw, 100%)" : void 0 }, "data-dsh-relay-location": "" },
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        style: compact ? { ...LOC.chip, minHeight: 44, minWidth: 44, maxWidth: "100%" } : LOC.chip,
        "aria-haspopup": "menu",
        "aria-expanded": menuOpen,
        "data-open": menuOpen ? "" : void 0,
        title: t(entries.viaRelay ? "currentVia" : "currentMachine", { name: name2 }),
        onClick: (e) => {
          const next = !menuOpen;
          setLocationMenu(next, next ? e.currentTarget ?? null : null);
        }
      },
      (0, import_react.createElement)(MonitorIcon, { size: 14 }),
      (0, import_react.createElement)("span", { style: { fontWeight: 600, ...compact ? ellipsis : {} } }, name2)
    )
  );
}
function RelayLocationPanel({ t, useDocumentPortal }) {
  const entries = useLocationEntries();
  const menuOpen = useLocationMenuOpen();
  const Portal = typeof useDocumentPortal === "function" ? useDocumentPortal() : null;
  const [, resize] = (0, import_react.useState)(0);
  (0, import_react.useEffect)(() => {
    if (!menuOpen || typeof window === "undefined") return;
    const update = () => resize((i) => i + 1);
    const viewport = window.visualViewport;
    const off = watchSize(update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      off();
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [menuOpen]);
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
    const onKey = (e) => {
      if (e.key === "Escape") setLocationMenu(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);
  if (!menuOpen || !entries || !entries.hasRelay) return null;
  const r = locationStore.anchor?.getBoundingClientRect?.();
  const win = typeof window === "undefined" ? null : window;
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
    ...LOC.panel,
    boxSizing: "border-box",
    minWidth: Math.min(width, 280),
    maxWidth: width,
    width: compact ? width : void 0,
    left,
    top: flip ? r.top - 6 : down ? r.bottom + 6 : y,
    transform: flip ? "translateY(-100%)" : void 0,
    maxHeight: flip ? above : down ? below : hgt,
    overflowY: "auto",
    overscrollBehavior: "contain",
    overflowWrap: "anywhere"
  };
  const row = compact ? { ...LOC.row, minHeight: 44, boxSizing: "border-box" } : LOC.row;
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
      t(entries.viaRelay ? "currentVia" : "currentMachine", { name: entries.current.name || entries.self || "" })
    ),
    entries.desk ? (0, import_react.createElement)("button", {
      type: "button",
      role: "menuitem",
      style: { ...row, fontWeight: 600 },
      "data-dsh-open-desk": "",
      onClick: () => openDesk()
    }, (0, import_react.createElement)(MonitorIcon, { size: 14 }), t("desk")) : null,
    // 第二段：此计算机（当前 relay 客户端自己）→ 高亮、无操作
    (0, import_react.createElement)(
      "button",
      {
        type: "button",
        role: "menuitem",
        disabled: true,
        style: row,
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
        style: { ...row, ...peer.selectable ? {} : LOC.rowDisabled },
        "data-dsh-relay-location-row": peer.id,
        "data-online": peer.online ? "true" : "false",
        title: peer.session ? t("desk") : peer.os || void 0,
        "data-session-device": peer.session ? "true" : void 0,
        onClick: () => {
          if (!peer.selectable) return;
          if (peer.session) return openDesk(peer.id);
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
      peer.session ? (0, import_react.createElement)("span", { style: LOC.hint }, t("desk")) : entries.desk && peer.online ? (0, import_react.createElement)("span", { style: LOC.hint }, t("wholeDevice")) : peer.os ? (0, import_react.createElement)("span", { style: LOC.hint }, peer.os) : null,
      peer.online ? null : (0, import_react.createElement)("span", { style: LOC.hint }, t("offlineBadge"))
    )),
    // 根据当前页面的访问方式提示切换行为。
    (0, import_react.createElement)(
      "div",
      { style: { ...LOC.hint, padding: "8px 8px 2px", borderTop: "1px solid var(--dsw-alias-border-l2,#e5e7eb)", marginTop: 6 } },
      entries.desk ? t("deskHint") : t(!entries.origin ? "noRelayAddress" : entries.viaRelay ? "switchHint" : "openInBrowser")
    )
  );
  if (Portal) return (0, import_react.createElement)(Portal, null, body);
  return body;
}
function RelayOriginBadge({ t }) {
  const compact = useCompact();
  const entries = useLocationEntries();
  if (!entries?.hasRelay || !entries.viaRelay) return null;
  const name2 = entries.current.name || entries.self || "";
  return (0, import_react.createElement)(
    "span",
    { style: compact ? { ...LOC.badge, maxWidth: "min(42vw, 100%)", minWidth: 0 } : LOC.badge, title: t("originBadge", { name: name2 }), "data-dsh-relay-origin": "" },
    (0, import_react.createElement)(MonitorIcon, { size: 12 }),
    (0, import_react.createElement)("span", { style: compact ? ellipsis : void 0 }, t("originBadge", { name: name2 }))
  );
}
function Switch(on, onClick, compact, label) {
  const background = on ? "var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f6ef7))" : "var(--dsw-alias-border-l2,#d1d5db)";
  return (0, import_react.createElement)(
    "button",
    {
      type: "button",
      role: "switch",
      "aria-label": label,
      "aria-checked": !!on,
      onClick,
      style: {
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        width: compact ? 44 : 38,
        height: compact ? 44 : 20,
        border: "none",
        padding: 0,
        cursor: "pointer",
        background: "transparent"
      }
    },
    (0, import_react.createElement)(
      "span",
      { style: { position: "relative", display: "block", width: 38, height: 20, borderRadius: 10, background } },
      (0, import_react.createElement)("span", { style: { position: "absolute", top: 2, left: on ? 19 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff" } })
    )
  );
}
function RelaySettingsTab({ rpcCall, t }) {
  const compact = useCompact();
  const S = compact ? phoneStyles : desktopStyles;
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
    style: { ...S.url, cursor: "pointer", userSelect: "none", ...compact ? { minHeight: 44, display: "grid", alignItems: "center" } : {} },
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
      { style: { display: "flex", gap: 6, marginTop: 6, alignItems: "center", flexWrap: compact ? "wrap" : void 0 } },
      (0, import_react.createElement)("input", {
        style: { ...S.input, width: 120, marginTop: 0, textAlign: "center", letterSpacing: 3, fontSize: compact ? 16 : 15 },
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
      { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: compact ? "wrap" : void 0 } },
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
      which === "lan" || compact ? null : (0, import_react.createElement)("span", { style: S.muted }, t("pinDesc"))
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
      Switch(false, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: true })), compact, t("lanSwitch"))
    ) : (0, import_react.createElement)(
      "div",
      null,
      (0, import_react.createElement)(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
        (0, import_react.createElement)("span", { style: { ...S.field, fontWeight: 600 } }, t("lanSwitch")),
        Switch(true, () => apply2(() => call(RELAY_ENDPOINTS.lanSetEnabled, { on: false })), compact, t("lanSwitch"))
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
            Switch(st.lanAuthEnabled !== false, () => apply2(() => call(RELAY_ENDPOINTS.lanAuthSetEnabled, { on: st?.lanAuthEnabled === false })), compact, t("lanAuthSwitch"))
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
      Array.isArray(st?.sessionDevices) ? (0, import_react.createElement)("button", {
        type: "button",
        style: S.primary,
        onClick: () => openDesk(),
        "data-dsh-open-desk": ""
      }, t("desk")) : null,
      (0, import_react.createElement)("div", { style: S.sectionLabel }, t("secAccess")),
      (0, import_react.createElement)(
        "div",
        { style: { display: "grid", gridTemplateColumns: compact ? "minmax(0, 1fr)" : "1fr 1fr", gap: 8 } },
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
        { style: { background: "var(--dsw-alias-bg-layer-1,#fff)", borderRadius: 12, maxWidth: 400, width: "100%", padding: "20px 22px", ...compact ? { boxSizing: "border-box", maxHeight: "100%", overflowY: "auto" } : {} } },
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
  const call = async (payload) => {
    const reply = await rpcCall(RELAY_ENDPOINTS.session, payload);
    const result = reply?.ok && reply.value;
    if (!result?.ok) {
      const code = result?.code || "UNAVAILABLE";
      throw Object.assign(new Error(code), { code });
    }
    return result.value;
  };
  if (installNativeChild(ctx, call)) return;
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
  const desk = createSessionDesk(call);
  const notices = createNotices(call, t);
  ctx.slots.inject("shell.overlay", () => ctx.slots.register(
    { name: "shell.overlay", id: "dsh-relay.requests", order: 101, locale: "dsh-relay" },
    () => {
      const entries = useLocationEntries();
      return entries?.desk && entries.hasRelay ? (0, import_react.createElement)(NoticeArea, { call, notices, t }) : null;
    }
  ));
  const navigate = (key) => ctx.layout?.selectPanel(key);
  const back = () => navigate(null);
  ctx.effect(() => {
    locationStore.navigate = navigate;
    return () => {
      if (locationStore.navigate === navigate) locationStore.navigate = null;
    };
  }, "dsh-relay: panel navigation");
  const index = createMachineIndex(call);
  ctx.slots.inject("main", () => ctx.slots.register(
    { name: "main", key: DEVICE_PANEL, locale: "dsh-relay" },
    () => {
      const { desk: request } = (0, import_react.useSyncExternalStore)(subscribeLocation, getLocationSnapshot);
      return (0, import_react.createElement)(SessionDesk, { desk, t, request, onClose: back, policy: (text) => (0, import_react.createElement)(DeviceSettings, { call, text, target: request?.preferences ? request?.target : null, index, desk }) });
    }
  ));
  ctx.slots.inject("sidebar.workspaces.header.action", () => ctx.slots.register(
    { name: "sidebar.workspaces.header.action", id: "dsh-relay.devices", order: 40, locale: "dsh-relay" },
    ({ busy }) => {
      const entries = useLocationEntries();
      if (!entries?.desk || !entries?.hasRelay) return null;
      return (0, import_react.createElement)(WorkspaceList, {
        desk,
        index,
        busy,
        t,
        onOpen: openDesk,
        self: entries.self,
        relayOrigin: entries.origin,
        renderUpdate: notices.renderUpdate,
        onLocal: (id) => ctx.uiWorkspace.openSession(id),
        onLocalNew: (id) => ctx.uiWorkspace.openWorkspace(id)
      });
    }
  ));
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
