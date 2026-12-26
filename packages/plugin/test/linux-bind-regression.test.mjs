// 回归测试：dsh-relay 在「dsh web 绑具体网卡（非回环）」的部署下必须可用。
//
// 两个根因都在这里钉死：
//
//   RC1（代理连不上上游）：dsh web 默认绑具体网卡（如 --host 9.135.10.91），
//        不监听 127.0.0.1。代理若把上游写死成回环，请求一律 502
//        （upstream unreachable: connect ECONNREFUSED 127.0.0.1:<port>）。
//        正确行为：上游地址取自 ctx.webServer.host。
//
//   RC2（设置页 RPC 全部 403）：dsh 0.3.0 移除了 ctx.connection.requestRejection。
//        插件按「API 存在与否」选择栅栏，API 消失后静默退化成「仅回环 Host」，
//        于是浏览器经内网 IP / 预览域名访问时 Host 不是回环，全被插件自己 403。
//        正确行为：dsh >= 0.3.0 复用平台准入（webserver/authorize 交给的 Peer，
//        或 ctx.connection.admit 复问），不再自己猜「什么 Host 可信」。
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const { createRelayService } = await import('../src/service.mjs');
const { installRpc } = await import('../src/rpc.mjs');

// ---------- RC1：代理上游地址 ----------

describe('RC1 proxy upstream address', () => {
  let upstream;
  let upstreamPort = 0;

  beforeEach(async () => {
    upstream = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>upstream</title></head><body>ok</body></html>');
    });
    await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
    upstreamPort = upstream.address().port;
  });

  afterEach(async () => {
    await new Promise((r) => upstream?.close(r));
  });

  test('dshHost 非回环时，代理连到该地址而不是写死 127.0.0.1', async () => {
    const created = [];
    const service = createRelayService({
      dshPort: upstreamPort,
      // dsh web 绑在具体网卡上（模拟 --host 9.135.10.91）
      dshHost: '127.0.0.1',
      port: 14191,
      hooks: {
        createProxy: async (opts) => {
          created.push(opts);
          return { port: opts.port, tunnelPort: opts.tunnelPort, close: async () => {} };
        },
      },
    });
    await service.startProxy();
    assert.equal(created.length, 1);
    assert.equal(created[0].upstream.host, '127.0.0.1');
    assert.equal(created[0].upstream.port, upstreamPort);
  });

  test('dshHost 显式传入时上游主机随之改变（默认不是 127.0.0.1）', async () => {
    const created = [];
    const service = createRelayService({
      dshPort: upstreamPort,
      dshHost: '10.0.0.7',
      port: 14192,
      hooks: {
        createProxy: async (opts) => {
          created.push(opts);
          return { port: opts.port, tunnelPort: opts.tunnelPort, close: async () => {} };
        },
      },
    });
    await service.startProxy();
    assert.equal(created[0].upstream.host, '10.0.0.7');
    assert.equal(created[0].upstream.port, upstreamPort);
  });
});

// ---------- RC2：RPC 准入栅栏 ----------

/** 造一个最小 ctx：只有 installRpc 用到的 webServer.register。 */
function makeCtx(overrides = {}) {
  const registered = [];
  const ctx = {
    webServer: {
      register(route) {
        registered.push(route);
        return () => {
          const i = registered.indexOf(route);
          if (i >= 0) registered.splice(i, 1);
        };
      },
    },
    connection: undefined,
    ...overrides,
  };
  ctx.__registered = registered;
  return ctx;
}

/** 造一个最小 req/res 对。 */
function makeReqRes({ host = '9.135.10.91:10081', method = 'POST', url = '/dsh-relay/relay.status' } = {}) {
  const chunks = [Buffer.from(JSON.stringify({ rpcId: 'r1', method: 'relay.status', payload: {} }))];
  const req = {
    method,
    url,
    headers: { host, 'content-type': 'application/json', 'content-length': String(chunks[0].length) },
    socket: { remoteAddress: '9.135.10.91', destroyed: false },
    [Symbol.asyncIterator]: async function* () { yield chunks[0]; },
    on() {},
    destroy() {},
  };
  const res = {
    statusCode: 200,
    body: '',
    headersSent: false,
    writableEnded: false,
    writeHead(status) { this.statusCode = status; this.headersSent = true; return this; },
    end(chunk) { if (chunk) this.body += chunk; this.writableEnded = true; },
    on() {},
  };
  return { req, res };
}

describe('RC2 rpc admission gate', () => {
  test('dsh >= 0.3.0：平台已准入并给出 Peer → 放行（非回环 Host 也放行）', async () => {
    const ctx = makeCtx();
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: { pong: true } }), log: console });
    const { req, res } = makeReqRes({ host: '9.135.10.91:10081' });
    await ctx.__registered[0].handler(req, res, { id: 'peer-1' });
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /"ok":true/);
  });

  test('dsh >= 0.3.0：无 Peer 时用 connection.admit 复问；准入通过则放行', async () => {
    const calls = [];
    const ctx = makeCtx({
      connection: {
        admit(request) {
          calls.push(request);
          return { peer: { id: 'peer-2' } };
        },
      },
    });
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: { pong: true } }), log: console });
    const { req, res } = makeReqRes({ host: '9.135.10.91:10081' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.host, '9.135.10.91:10081');
  });

  test('dsh >= 0.3.0：admit 拒绝时回 403（不再退化成仅回环判定）', async () => {
    const ctx = makeCtx({
      connection: { admit: () => ({ rejection: 403 }) },
    });
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: {} }), log: console });
    const { req, res } = makeReqRes({ host: 'evil.example.com' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 403);
  });

  test('dsh 0.2.x：requestRejection 存在时按其判定（回环 Host 放行）', async () => {
    const seen = [];
    const ctx = makeCtx({
      connection: {
        requestRejection(req) {
          seen.push(req);
          return undefined; // 放行
        },
      },
    });
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: { pong: true } }), log: console });
    const { req, res } = makeReqRes({ host: '9.135.10.91:10081' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(seen.length, 1);
  });

  test('dsh 0.2.x：requestRejection 返回 401 时回 401', async () => {
    const ctx = makeCtx({ connection: { requestRejection: () => 401 } });
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: {} }), log: console });
    const { req, res } = makeReqRes();
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 401);
  });

  test('最老版本（无 connection API）：非回环 Host 仍被拒（回环兜底语义不变）', async () => {
    const ctx = makeCtx();
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: {} }), log: console });
    const { req, res } = makeReqRes({ host: '9.135.10.91:10081' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 403);
  });
});
