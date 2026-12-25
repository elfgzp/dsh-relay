// 代理会话握手自愈回归：
//   DSH 重启后手机浏览器仍带着上一个进程签发的 dsh-auth cookie（30 天有效期），
//   代理若因「有 cookie」而跳过 token 注入，手机会永远卡在
//   "dsh web authentication required" 鉴权页。
//   修复语义：上游 401 → 剥旧 cookie + 注入新 token 重试一次（仅 GET/HEAD，有界）。
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const { createRelayProxy, stripDshAuthCookies } = await import('../src/proxy.mjs');

const PIN = '12345678';
const DSH_TOKEN = 'launch-token-abc';
const GOOD_COOKIE = 'v1.good';
const HOST = 'dsh.example.test';
const PORT_PROXY = 13190;

let stub;
let stubPort = 0;
let proxy;

before(async () => {
  // 模拟真实 DSH web 的鉴权行为
  stub = http.createServer((req, res) => {
    const cookies = Object.fromEntries(
      String(req.headers.cookie ?? '').split(';').map((s) => s.trim()).filter(Boolean)
        .map((p) => [p.slice(0, p.indexOf('=') > 0 ? p.indexOf('=') : p.length), p.slice(p.indexOf('=') + 1)]),
    );
    if (cookies['dsh-auth-test'] === GOOD_COOKIE) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html><head><title>ok-cookie</title></head><body>hello</body></html>');
      return;
    }
    if ((req.url ?? '').includes(`token=${DSH_TOKEN}`)) {
      res.writeHead(303, {
        location: '/',
        'set-cookie': `dsh-auth-test=${GOOD_COOKIE}; Path=/; HttpOnly`,
      });
      res.end();
      return;
    }
    res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('dsh web authentication required; reopen the URL printed by dsh web.');
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  stubPort = stub.address().port;

  proxy = await createRelayProxy({
    port: PORT_PROXY,
    host: '127.0.0.1',
    upstream: { host: '127.0.0.1', port: stubPort },
    auth: { sessionKey: 'sk', getPin: () => PIN, isProtected: () => true },
    launchToken: () => DSH_TOKEN,
    log: () => {},
  });
});

after(async () => {
  await proxy?.close();
  await new Promise((r) => stub?.close(r));
});

function get(path, cookie) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: PORT_PROXY, path, method: 'GET', headers: { host: HOST, ...(cookie ? { cookie } : {}) } },
      (res) => {
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

function postForm(path, fields) {
  const body = new URLSearchParams(fields).toString();
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: PORT_PROXY,
        path,
        method: 'POST',
        headers: {
          host: HOST,
          'content-type': 'application/x-www-form-urlencoded',
          'content-length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let out = '';
        res.on('data', (c) => { out += c; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: out }));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

describe('proxy 会话握手自愈', () => {
  test('stripDshAuthCookies：只剥 dsh-auth-*，保留其它 cookie', () => {
    assert.equal(stripDshAuthCookies('dsh-auth-x=old; dsh_relay_auth=keep; foo=bar'), 'dsh_relay_auth=keep; foo=bar');
    assert.equal(stripDshAuthCookies('dsh-auth-x=old'), '');
    assert.equal(stripDshAuthCookies(''), '');
  });

  test('无 cookie + ?token=PIN → 注入 launch token → 200 过渡页 + DSH cookie', async () => {
    const res = await get(`/?token=${PIN}`);
    assert.equal(res.status, 200, '注入后的 303 应转为 200 过渡页');
    assert.ok(res.body.includes('opening'), '应返回过渡页');
    assert.ok((res.headers['set-cookie'] ?? []).some((c) => c.includes(`dsh-auth-test=${GOOD_COOKIE}`)), '应把 DSH 会话 cookie 透传给浏览器');
  });

  test('带失效 dsh-auth cookie → 上游 401 → 自动剥旧 cookie 注入新 token 自愈', async () => {
    const res = await get(`/?token=${PIN}`, 'dsh-auth-test=STALE; dsh_relay_auth=x');
    assert.equal(res.status, 200, `应自愈为 200，实际：${res.status} ${res.body.slice(0, 80)}`);
    assert.ok((res.headers['set-cookie'] ?? []).some((c) => c.includes(`dsh-auth-test=${GOOD_COOKIE}`)), '应重新种上有效 DSH cookie');
    assert.ok(!res.body.includes('authentication required'), '不得把上游鉴权错误透传给用户');
  });

  test('带有效 dsh-auth cookie → 直接透传（不浪费注入次数）', async () => {
    const res = await get(`/?token=${PIN}`, `dsh-auth-test=${GOOD_COOKIE}`);
    assert.equal(res.status, 200);
    assert.ok(res.body.includes('ok-cookie'), '有效 cookie 应直达上游 200');
    assert.ok(res.body.includes('hello'));
  });

  test('launchToken 为空且带失效 cookie → 401 原样透传（有界，不死循环）', async () => {
    const p2 = await createRelayProxy({
      port: PORT_PROXY + 1,
      host: '127.0.0.1',
      upstream: { host: '127.0.0.1', port: stubPort },
      auth: { sessionKey: 'sk', getPin: () => PIN, isProtected: () => true },
      launchToken: () => '',
      log: () => {},
    });
    try {
      const res = await new Promise((resolve, reject) => {
        const req = http.request(
          { host: '127.0.0.1', port: PORT_PROXY + 1, path: `/?token=${PIN}`, method: 'GET', headers: { host: HOST, cookie: 'dsh-auth-test=STALE' } },
          (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => resolve({ status: r.statusCode, body: b })); },
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(res.status, 401);
      assert.ok(res.body.includes('authentication required'), '注入不了时上游 401 应透传');
    } finally {
      await p2.close();
    }
  });
});

describe('PIN 登录页文案', () => {
  test('首次访问（无 cookie 无 ?token=）→ 只给输入框，不提示「密码错误」', async () => {
    const res = await get('/');
    assert.equal(res.status, 200, '未认证 GET 应返回 PIN 页');
    assert.ok(res.body.includes('action="/auth/login"'), '应渲染 PIN 输入表单');
    assert.ok(!res.body.includes('Wrong PIN'), '首次访问不得提示密码错误');
  });

  test('带错 ?token= → 提示「密码错误」', async () => {
    const res = await get('/?token=00000000');
    assert.equal(res.status, 200, '未认证 GET 应返回 PIN 页');
    assert.ok(res.body.includes('Wrong PIN'), '带错 token 应提示密码错误');
  });

  test('POST 错密码 → 提示「密码错误」', async () => {
    const res = await postForm('/auth/login', { token: '00000000' });
    assert.equal(res.status, 200, '登录失败应回到 PIN 页');
    assert.ok(res.body.includes('Wrong PIN'), '登录失败应提示密码错误');
  });
});
