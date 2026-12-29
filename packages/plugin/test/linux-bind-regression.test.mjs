// 回归测试：dsh-relay 在「dsh web 绑具体网卡（非回环）」的部署下必须可用。
//
// 两个根因都在这里钉死：
//
//   RC1（代理连不上上游）：dsh web 默认绑具体网卡（如 --host 192.0.2.15），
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
      // dsh web 绑在具体网卡上（模拟 --host 192.0.2.15）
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
      dshHost: '192.0.2.7',
      port: 14192,
      hooks: {
        createProxy: async (opts) => {
          created.push(opts);
          return { port: opts.port, tunnelPort: opts.tunnelPort, close: async () => {} };
        },
      },
    });
    await service.startProxy();
    assert.equal(created[0].upstream.host, '192.0.2.7');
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
function makeReqRes({ host = '192.0.2.15:3080', method = 'POST', url = '/dsh-relay/relay.status', payload = {} } = {}) {
  const chunks = [Buffer.from(JSON.stringify({ rpcId: 'r1', method: url.split('/').at(-1), payload }))];
  const req = {
    method,
    url,
    headers: { host, 'content-type': 'application/json', 'content-length': String(chunks[0].length) },
    socket: { remoteAddress: '192.0.2.15', destroyed: false },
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
    const { req, res } = makeReqRes({ host: '192.0.2.15:3080' });
    await ctx.__registered[0].handler(req, res, { id: 'peer-1', principal: { kind: 'owner' } });
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /"ok":true/);
  });

  test('dsh >= 0.3.0：无 Peer 时用 connection.admit 复问；准入通过则放行', async () => {
    const calls = [];
    const ctx = makeCtx({
      connection: {
        admit(request) {
          calls.push(request);
          return { peer: { id: 'peer-2', principal: { kind: 'owner' } } };
        },
      },
    });
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => ({ ok: true, value: { pong: true } }), log: console });
    const { req, res } = makeReqRes({ host: '192.0.2.15:3080' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.host, '192.0.2.15:3080');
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
    const { req, res } = makeReqRes({ host: '192.0.2.15:3080' });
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
    const { req, res } = makeReqRes({ host: '192.0.2.15:3080' });
    await ctx.__registered[0].handler(req, res);
    assert.equal(res.statusCode, 403);
  });
});

describe('Relay management requires an authenticated owner when DSH provides peers', () => {
  const owner = { principal: { kind: 'owner' } };
  const guest = { principal: { kind: 'guest' } };
  const managed = [
    ['relay.session', { op: 'devices' }],
    ['relay.session', { op: 'grant', confirm: true }],
    ['relay.enrollState', {}],
    ['relay.enroll', { redacted: true }],
    ['relay.enroll.cancel', { redacted: true }],
  ];
  const endpoints = [
    ...managed, ['relay.status', {}], ['relay.setConfig', {}], ['lan.setEnabled', {}],
    ['relay.enroll', {}], ['relay.enroll.cancel', {}], ['relay.reset', {}], ['tunnel.start', {}],
  ];
  async function check(connection, peer, requests, expected) {
    const ctx = makeCtx({ connection });
    let handled = 0;
    installRpc(ctx, { channel: '/dsh-relay', handler: async () => { handled++; return { ok: true }; } });
    for (const [method, payload] of requests) {
      const { req, res } = makeReqRes({ host: 'localhost', url: '/dsh-relay/' + method, payload });
      req.socket.remoteAddress = '127.0.0.1';
      await ctx.__registered[0].handler(req, res, peer);
      assert.equal(res.statusCode, expected, method);
    }
    assert.equal(handled, expected === 200 ? requests.length : 0);
  }
  test('owner accepted from DSH route and admission API', async () => {
    await check(undefined, owner, endpoints, 200);
    await check({ admit: () => ({ peer: owner }) }, undefined, endpoints, 200);
  });
  test('non-owners, incomplete principals and inactive peers cannot trigger any handler', async () => {
    for (const peer of [guest, {}, null, { ...owner, signal: AbortSignal.abort() }]) {
      await check({ admit: () => ({ peer: owner }) }, peer, endpoints, 403);
      await check({ admit: () => ({ peer }) }, undefined, endpoints, 403);
    }
    await check({ admit: () => ({}) }, undefined, endpoints, 403);
  });
  test('legacy loopback and rejection-only APIs cannot authorize assisted enrollment', async () => {
    await check(undefined, undefined, managed, 403);
    await check({ requestRejection: () => undefined }, undefined, managed, 403);
  });
});
