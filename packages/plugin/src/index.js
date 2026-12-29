// dsh-relay 插件入口：手机/外网经你自己的中继服务端访问 DSH
//
// 设置一级入口「DSH Relay」：
//   - 局域网二维码（代理随插件启动，开箱即用）
//   - 中继服务端（填服务端地址 + 密钥串 → 手机任意网络可访问，断线自动重连）
//
// 访问密码：8 位 PIN，公网/局域网分开，存 $DSH_HOME/dsh-relay/（0600）。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomInt } from 'node:crypto';

import { createNativeTarget } from './native-target.mjs';
import { installNativeRoutes, nativeBrowser } from './native-source.mjs';
import { createRelayService } from './service.mjs';
import { checkRelayScope } from './relay.mjs';
import { installRpc } from './rpc.mjs';
import { createSessionAccess, sessionError } from './session-access.mjs';
import { createPreferences } from './permissions.mjs';
import { createUpdateRunner } from './update-runner.mjs';
import { createSessionHost } from './session-host.mjs';
import {
  lanEnabled, setLanEnabled, lanAuthEnabled, setLanAuthEnabled,
  lanIpOverride, setLanIpOverride, pinCustom, setPinCustom,
  relayEnabled, setRelayEnabled, relayUrl, setRelayUrl, relayToken, setRelayToken, relayCaFile, relayRedactNetwork,
  accessMode, setAccessMode, tunnelConfig, setTunnelConfig,
  tunnelInletPort, setTunnelInletPort,
  resetSettings, proxyPort,
} from './settings.mjs';

const name = 'dsh-relay';
const inject = ['connection', 'webServer'];

// ---------- 访问密码存储 ----------
const PIN_RE = /^[a-zA-Z0-9]{8}$/;

function homeDir() {
  return process.env.DSH_HOME ?? join(homedir(), '.dsh');
}

function pinPath(kind) {
  return join(homeDir(), 'dsh-relay', kind === 'public' ? 'token' : 'token-lan');
}

function readPin(kind) {
  try {
    const v = readFileSync(pinPath(kind), 'utf8').trim();
    if (PIN_RE.test(v)) return v;
  } catch { /* 无文件 */ }
  return null;
}

function writePin(kind, value) {
  try {
    mkdirSync(dirname(pinPath(kind)), { recursive: true });
    writeFileSync(pinPath(kind), value, { mode: 0o600 });
  } catch { /* 忽略 */ }
  return value;
}

function getPin(kind) {
  return readPin(kind) ?? writePin(kind, String(randomInt(10_000_000, 100_000_000)));
}

function setCustomPin(kind, value) {
  const v = String(value ?? '').trim();
  if (!PIN_RE.test(v)) throw new Error('密码必须是 8 位英文字母或数字 | PIN must be exactly 8 letters/digits');
  writePin(kind, v);
  setPinCustom(kind, true);
  return v;
}

function resetPins() {
  writePin('public', String(randomInt(10_000_000, 100_000_000)));
  writePin('lan', String(randomInt(10_000_000, 100_000_000)));
  setPinCustom('public', false);
  setPinCustom('lan', false);
  return { public: getPin('public'), lan: getPin('lan') };
}

// ---------- 插件 apply ----------

export function apply(ctx, config = {}, internals = {}) {
  const logger = ctx.logger?.(name) ?? console;
  const dshPort = internals.dshPort ?? ctx.webServer?.port;
  if (!dshPort) {
    logger.error('dsh-relay: webServer port unavailable | 拿不到 dsh web 端口，插件无法工作');
    return () => {};
  }
  // dsh web 的绑定地址：代理必须连到它实际监听的那个地址。
  // dsh web 默认绑具体网卡（如 --host 192.0.2.15），不监听 127.0.0.1，
  // 所以这里不能写死回环，否则代理一律 502（upstream unreachable）。
  const dshHost = internals.dshHost ?? ctx.webServer?.host ?? '127.0.0.1';

  const pluginVersion = (() => {
      try { return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version; } catch { return ''; }
    })();
  const nativeEnabled = config.nativeViews === true;
  let target, routes;
  const native = {
    enabled: () => !!target && !!routes,
    recheck: () => { target?.recheck(); routes?.recheck(); },
    accept: (ws,identity) => target?.accept(ws,identity),
  };
  const service = internals.service ?? createRelayService({
    dshPort,
    dshHost,
    port: internals.port ?? config.port ?? (proxyPort() || 3082),
    home: internals.home,
    hooks: internals.hooks ?? {},
    onSessionRequest: packet => sessions.receive(packet),
    native,
    getLanIpOverride: () => lanIpOverride(),
    getLanEnabled: () => lanEnabled(),
    getLanAuthEnabled: () => lanAuthEnabled(),
    getPins: () => ({ public: getPin('public'), lan: getPin('lan') }),
    isPinCustom: (kind) => pinCustom(kind),
    getRelayConfig: () => ({
      url: relayUrl(), token: relayToken(), caFile: relayCaFile(),
      enabled: relayEnabled(), redactNetwork: relayRedactNetwork(),
    }),
    saveRelayConfig: async ({ url, token, redactNetwork }) => {
      if (url !== undefined && url !== '') setRelayUrl(url);
      if (token !== undefined && token !== '') setRelayToken(token, { redactNetwork });
      setRelayEnabled(true);
    },
    // ---- 外接隧道 ----
    getTunnelConfig: () => tunnelConfig(),
    getTunnelInletPort: () => tunnelInletPort(),
    saveTunnelInletPort: (p) => { setTunnelInletPort(p); },
    getAccessMode: () => accessMode(),
    setAccessMode: (mode) => { setAccessMode(mode); },
    pluginVersion,
    onRelayReady: () => {
      logger.info('dsh-relay: relay ready | 中继已就绪');
    },
    // dsh web 浏览器会话启动 token：新版 dsh 要求根路径带一次 ?token= 换会话 cookie。
    // token 每次进程启动都变，必须实时取。
    // 0.2.x：ctx.connection.authenticatedUrl(baseUrl) 直接给带 token 的 URL。
    // 0.3.0：该 API 移入 host-authentication-token 插件（BrowserAuth 实例，不挂 ctx），
    // 官方取法是 emit webserver/entry-url 事件同步收集（照抄 dsh-client-remote-connection）。
    launchToken: internals.launchToken ?? (() => {
      try {
        if (typeof ctx.connection?.authenticatedUrl === 'function') {
          const url = new URL(ctx.connection.authenticatedUrl(`http://${dshHost}:${dshPort}`));
          return url.searchParams.get('token') ?? '';
        }
        // dsh >= 0.3.0：emit 收集带 token 的入口 URL
        if (!ctx.webServer) return '';
        const entries = [];
        ctx.emit(ctx.webServer, 'webserver/entry-url', `http://${dshHost}:${dshPort}`, entries);
        const token = entries
          .map((entry) => { try { return new URL(entry.url).searchParams.get('token'); } catch { return null; } })
          .find(Boolean);
        return token ?? '';
      } catch {
        return '';
      }
    }),
    log: logger,
  });

  // Optional on older DSH builds. Keep the owner's UI usable as a client even
  // when this host has no controller. No incoming workspace access by default.
  let sessionHost = null;
  const preferences = createPreferences(join(internals.home ?? homeDir(), 'dsh-relay', 'session-permissions.json'), relayUrl);
  if (nativeEnabled && typeof ctx.webServer?.registerUpgrade==='function') {
    ctx.inject?.(['connection:authentication'],scope=>{
      const roster=()=>service.sessionPeers();
      try {
        target=createNativeTarget(scope,{roster,preferences,port:dshPort,host:dshHost});
        routes=installNativeRoutes(ctx.webServer,{roster,open:p=>service.openNative(p),owns:p=>target?.owns(p)});
        const script='('+nativeBrowser.toString()+')(window);';
        scope.on('webserver/index-inject',(table,peer)=>{
          if(target?.owns(peer))table.unshift({kind:'script',placement:'head',text:script});
        });
        native.recheck();
      } catch {
        routes?.close(); void target?.close(); routes=target=null;
        logger.warn('dsh-relay: native views unavailable on this host');
        return;
      }
      scope.effect(()=>async ()=>{
        const active=target;
        routes?.close(); routes=target=null;
        await active?.close();
      }, 'dsh-relay: withdraw native views');
    });
  }
  const updater = createUpdateRunner(ctx, {currentVersion:pluginVersion, release:config.updateRelease, restart:internals.restart});
  const sessions = createSessionAccess({service, host: () => sessionHost, preferences, updater});
  const maintenance = setInterval(() => { void sessions.tick(); }, 15000);
  maintenance.unref?.();
  ctx.inject?.(['sessionController', 'workspaceRegistry'], scope => {
    const adapter = createSessionHost(scope);
    sessionHost = adapter;
    scope.effect(() => () => {
      if (sessionHost === adapter) { sessionHost = null; sessions.clear(); }
    }, 'dsh-relay: clear session grants');
  });

  // RPC 端点
  const handler = async (endpoint, payload, _signal, peer) => {
    if (peer && target?.owns(peer)) {
      if(endpoint!=='relay.session' || payload?.op!=='devices')return fail('Not available in a nested view');
      const r=service.sessionPeers();
      return ok(r ? {ok:true,value:{self:r.self,instance:r.instance}} : {ok:false,code:'OFFLINE'});
    }
    const statusPayload = async () => {
      const s = await service.status();
      return ok({
        ...s,
        accessToken: getPin('public'),
        lanToken: getPin('lan'),
        publicPinCustom: pinCustom('public'),
        lanPinCustom: pinCustom('lan'),
      });
    };

    switch (endpoint) {
      case 'relay.session':
        // Keep business errors inside the success value: the RPC client drops
        // unknown protocol error codes. Never expose a backend error message.
        try { return ok({ ok: true, value: await sessions.call(payload) }); }
        catch (error) { return ok({ ok: false, code: sessionError(error) }); }
        finally { if(payload?.op==='control' || payload?.op==='pair') native.recheck(); }

      case 'relay.status':
        return await statusPayload();

      // 在线机器清单（服务端 peers 帧快照）：{ self, peers:[{id,name,hostname,os,online}] }
      // 走既有 /dsh-relay/ 前缀路由与 loopback 栅栏 —— 不新增任何免鉴权 HTTP 面。
      case 'relay.peers':
        return ok(service.peers());

      case 'relay.start': {
        if (payload?.confirm !== true) {
          return fail('开启前请确认安全提示 | please confirm the security notice first');
        }
        try {
          await service.startRelay();
          setRelayEnabled(true);
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
        return await statusPayload();
      }

      case 'relay.stop':
        service.stopRelay();
        setRelayEnabled(false);
        return await statusPayload();

      case 'relay.setConfig': {
        try {
          if (payload?.caFile) return fail('请在主机本地配置 CA | Configure the CA on the host');
          if (payload?.url !== undefined) {
            checkRelayScope({ url: relayUrl(), caFile: relayCaFile() }, payload.url);
            setRelayUrl(payload.url);
          }
          if (payload?.token !== undefined && payload.token !== '') setRelayToken(payload.token);
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
        return await statusPayload();
      }

      case 'relay.enrollState':
        return ok(service.enrollState());

      case 'relay.enroll': {
        const url = String(payload?.url ?? '').trim();
        if (!url) return fail('请填写服务端地址 | server address required');
        try {
          await service.enroll(url, String(payload?.code ?? ''), { onlyIfUnconfigured: payload.redacted === true });
        } catch (err) { return fail(err?.message ?? String(err)); }
        return payload.redacted === true ? ok(service.enrollState()) : await statusPayload();
      }

      case 'relay.enroll.cancel':
        service.enrollCancel();
        return payload?.redacted === true ? ok(service.enrollState()) : await statusPayload();

      // ---- 外接隧道 ----
      case 'tunnel.status':
        return await statusPayload();

      case 'tunnel.detect':
        return ok({ tools: service.tunnelDetect() });

      case 'tunnel.setConfig': {
        try {
          setTunnelConfig({
            ...(payload?.tool !== undefined ? { tool: payload.tool } : {}),
            ...(payload?.binPath !== undefined ? { binPath: payload.binPath } : {}),
            ...(payload?.config !== undefined ? { config: payload.config } : {}),
          });
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
        return await statusPayload();
      }

      case 'tunnel.validate': {
        try {
          return ok(await service.tunnelValidate());
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
      }

      case 'tunnel.installTool': {
        try {
          const r = await service.installTunnelTool();
          return ok({ ...r, ...(await service.status()) });
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
      }

      case 'tunnel.start': {
        if (payload?.confirm !== true) {
          return fail('开启前请确认安全提示 | please confirm the security notice first');
        }
        try {
          await service.startTunnel();
        } catch (err) {
          return fail(err?.message ?? String(err));
        }
        return await statusPayload();
      }

      case 'tunnel.stop':
        service.stopTunnel();
        return await statusPayload();

      case 'lan.setEnabled':
        await service.rebindLan(payload?.on === true);
        setLanEnabled(payload?.on === true);
        return await statusPayload();

      case 'lanAuth.setEnabled':
        setLanAuthEnabled(payload?.on === true);
        return await statusPayload();

      case 'lan.setOverride':
        try { setLanIpOverride(payload?.ip ?? ''); } catch (err) { return fail(err?.message ?? String(err)); }
        return await statusPayload();

      case 'pin.setCustom': {
        const which = payload?.which === 'public' || payload?.which === 'lan' ? payload.which : null;
        if (!which) return fail('未知密码类型 | unknown PIN kind');
        try { setCustomPin(which, payload?.value); } catch (err) { return fail(err?.message ?? String(err)); }
        return await statusPayload();
      }

      case 'relay.reset': {
        if (payload?.confirm !== true) return fail('恢复出厂需要确认 | reset requires confirmation');
        service.stopRelay();
        service.stopTunnel();
        service.enrollCancel();
        preferences.reset();
        sessions.clear();
        resetSettings();
        await service.rebindLan(lanEnabled());
        const pins = resetPins();
        return ok({ ...(await service.status()), accessToken: pins.public, lanToken: pins.lan });
      }

      default:
        return fail(`Unknown endpoint: ${endpoint}`);
    }
  };

  function fail(message) {
    return { ok: false, error: { code: 'bad-request', message, details: { issues: [{ message }] } } };
  }
  function ok(value) { return { ok: true, value }; }

  const disposeRpc = installRpc(ctx, { channel: '/dsh-relay', handler, log: logger });

  // 代理随插件启动；按持久化接入方式自动恢复（relay / tunnel / lan）
  void service.startProxy()
    .then((p) => {
      logger.info('dsh-relay: proxy ready on :%d (tunnel inlet :%s) | 本地代理已就绪', p.port, p.tunnelPort ?? '-');
      return service.restoreIfNeeded();
    })
    .catch((err) => {
      logger.error('dsh-relay: proxy start failed | 代理启动失败: %s', err?.message ?? err);
    });

  ctx.effect(() => async () => {
    clearInterval(maintenance);
    sessions.clear();
    try { disposeRpc?.(); } catch { /* 忽略 */ }
    await service.dispose();
  }, 'dsh-relay: stop proxy and relay');
}

export { name, inject };
