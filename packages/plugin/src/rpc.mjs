// dsh-relay RPC：设置页 ⇄ Host 控制通道（POST /dsh-relay/<endpoint>）
//
// 挂在插件自己 inject 的 webServer 上。信任栅栏按 DSH 版本分三代：
//   · dsh >= 0.3.0：webserver/authorize 已经做过准入，handler 直接拿到 peer；
//     没有 peer 时用 ctx.connection.admit(req) 复问一次（含 Host/Origin 栅栏
//     与凭据校验）。
//   · dsh 0.2.x：ctx.connection.requestRejection(req)（0.3.0 已移除）。
//   · 更老：退回回环 Host 判定。
// 注意：0.3.0 里 requestRejection 已被移除，若仍按老 API 判断存在性就会
// 静默落到「仅回环」兜底 —— 浏览器经预览域名/内网 IP 访问时 Host 不是回环，
// 全部请求被插件自己 403 掉，设置页永远拿不到状态。
// wire 格式遵循 DSH 的 client-request / server-response 信封：
// {rpcId, method, payload} → {type:'server-response', rpcId, result}。

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
const BODY_MAX = 8 * 1024 * 1024;
const SEGMENT_RE = /^[A-Za-z0-9_$.-]+$/;

function ok(value) { return { ok: true, value }; }
function fail(message) {
  return { ok: false, error: { code: 'bad-request', message, details: { issues: [{ message }] } } };
}

function endpointFromPath(channel, pathname) {
  if (!pathname.startsWith(`${channel}/`)) return undefined;
  const endpoint = pathname.slice(channel.length + 1);
  if (endpoint.split('/').some((seg) => seg === '' || seg === '.' || seg === '..' || !SEGMENT_RE.test(seg))) return undefined;
  return endpoint;
}

/** 旧版 dsh 兜底栅栏：仅 loopback。 */
function trustedLoopback(req) {
  const host = String(req.headers?.host ?? '');
  if (!LOOPBACK.has(host.split(':')[0])) return false;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try { return new URL(origin).host === host; } catch { return false; }
}

/**
 * @param {object} opts
 * @param {string} opts.channel  如 '/dsh-relay'
 * @param {(endpoint: string, payload: object, signal: AbortSignal) => Promise<object>} opts.handler
 */
export function installRpc(ctx, { channel, handler, log = console }) {
  const webServer = ctx?.webServer;
  if (!webServer || typeof webServer.register !== 'function') {
    log.warn?.('dsh-relay: webServer unavailable — settings page disabled | 无 webServer，设置页不可用');
    return () => {};
  }

  /**
   * 准入判定。返回 undefined 表示放行，否则返回要回给浏览器的状态码。
   * @param {import('node:http').IncomingMessage} req
   * @param {unknown} peer dsh >= 0.3.0 由 webserver/authorize 判定的 Peer
   */
  function authorize(req, peer) {
    const connection = ctx?.connection;
    // dsh >= 0.3.0：平台已完成准入并把 Peer 交给 handler —— 复用平台判定，
    // 不再自行猜测「什么 Host 算可信」。
    if (peer !== undefined) return undefined;
    // dsh >= 0.3.0：没有 Peer 时显式复问一次准入（Host/Origin 栅栏 + 凭据）。
    if (typeof connection?.admit === 'function') {
      try {
        const admission = connection.admit({
          headers: req.headers,
          method: req.method,
          url: req.url,
          socket: req.socket,
        });
        if (admission && typeof admission === 'object' && !('rejection' in admission)) return undefined;
        const status = Number(admission?.rejection ?? 403);
        return status === 401 || status === 403 || status === 503 ? status : 403;
      } catch {
        return 403;
      }
    }
    // dsh 0.2.x：旧 API（0.3.0 已移除）。必须以方法形式调用，this 指向不能丢。
    if (typeof connection?.requestRejection === 'function') {
      try {
        const rejection = connection.requestRejection(req);
        return rejection === undefined ? undefined : rejection;
      } catch {
        return 403;
      }
    }
    // 最老版本：仅回环。
    if (!trustedLoopback(req)) return 403;
    return undefined;
  }

  async function bridge(req, res) {
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableEnded) abort.abort(); });

    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > BODY_MAX) {
      res.writeHead(413).end();
      req.destroy();
      return;
    }
    const chunks = [];
    let received = 0;
    for await (const chunk of req) {
      received += chunk.length;
      if (received > BODY_MAX) { res.writeHead(413).end(); req.destroy(); return; }
      chunks.push(chunk);
    }

    let result;
    const url = `http://${req.headers.host ?? '127.0.0.1'}${req.url}`;
    try {
      const mediaType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      const endpoint = endpointFromPath(channel, new URL(req.url, 'http://x').pathname);
      if (req.method !== 'POST' || endpoint === undefined) {
        res.writeHead(404).end('not found');
        return;
      }
      if (mediaType !== 'application/json') {
        res.writeHead(415).end('content type must be application/json');
        return;
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {
        res.writeHead(400).end('body is not JSON');
        return;
      }
      const rpcId = typeof body?.rpcId === 'string' ? body.rpcId : 'invalid-request';
      const method = typeof body?.method === 'string' ? body.method : null;
      if (rpcId === 'invalid-request' || method === null || method !== endpoint) {
        result = { ok: false, error: { code: 'bad-request', message: 'invalid client-request', details: { issues: [] } } };
      } else {
        try {
          result = await handler(endpoint, body.payload ?? {}, abort.signal);
        } catch (err) {
          log.error?.('dsh-relay: rpc %s failed | RPC 失败: %s', endpoint, err?.message ?? err);
          result = fail(err?.message ?? String(err));
        }
      }
      const payload = JSON.stringify({ type: 'server-response', rpcId, result });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(payload);
    } catch (err) {
      // bridge 层异常：能回就回 500
      try { res.writeHead(500).end(`handler failure: ${String(err)}`); } catch { /* 已发送 */ }
    }
  }

  const route = {
    kind: 'prefix',
    path: channel,
    handler: async (req, res, peer) => {
      const rejection = authorize(req, peer);
      if (rejection !== undefined) {
        res.writeHead(rejection, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(rejection === 401 ? 'unauthorized' : 'forbidden');
        return;
      }
      await bridge(req, res);
    },
  };

  const registered = webServer.register(route);
  if (typeof registered === 'function') return () => { try { registered(); } catch { /* 忽略 */ } };
  if (registered && typeof registered.then === 'function') {
    return async () => { try { const d = await registered; if (typeof d === 'function') d(); } catch { /* 忽略 */ } };
  }
  return () => {};
}
