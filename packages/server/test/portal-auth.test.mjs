// 入口页门户密码：RELAY_PORTAL_PASSWORD 配置后 /_/ 与 ?pick= 需先通过密码（cookie 30 天）
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import crypto from 'node:crypto';

const { createRelayServer } = await import('../src/server.mjs');

const PORT_P = 13640;
const TOKEN_A = 'token-a-0123456789abcdef';
const PW = 'pw-123456';
const PORTAL_HASH = crypto.createHash('sha256').update(`dsh-relay-portal|${PW}`).digest('hex');

let relay;
before(async () => {
  relay = createRelayServer({
    port: PORT_P, host: '127.0.0.1', portalPassword: PW,
    clients: [{ id: 'alpha', token: TOKEN_A }, { id: 'default', token: 'token-b-0123456789abc' }],
  });
  await relay.listen();
});
after(async () => { await relay.close(); });

function raw(bytes, port = PORT_P, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { s.destroy(); resolve(buf.toString('latin1')); }, timeoutMs);
    s.on('data', (d) => { buf = Buffer.concat([buf, d]); });
    s.on('error', () => { clearTimeout(timer); resolve(buf.toString('latin1')); });
    s.on('close', () => { clearTimeout(timer); resolve(buf.toString('latin1')); });
    s.on('connect', () => s.write(bytes));
  });
}
const utf8 = (res) => Buffer.from(res, 'latin1').toString('utf8');
const post = (body) =>
  `POST /_/ HTTP/1.1\r\nHost: r.test\r\ncontent-type: application/x-www-form-urlencoded\r\ncontent-length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;

describe('入口页门户密码', () => {
  test('GET /_/ 未通过门户 → 401 登录表单（保留 pick 隐藏域）', async () => {
    const res = utf8(await raw(`GET /_/?pick=alpha HTTP/1.1\r\nHost: r.test\r\nConnection: close\r\n\r\n`));
    assert.ok(res.includes('401 Unauthorized'), res);
    assert.ok(res.includes('name="pick" value="alpha"'), res);
    assert.ok(res.includes('type="password"'), res);
  });

  test('裸路径 / 落到入口页时同样要过门户密码（双默认候选）', async () => {
    const res = utf8(await raw(`GET / HTTP/1.1\r\nHost: r.test\r\nConnection: close\r\n\r\n`));
    assert.ok(res.includes('401 Unauthorized'), res);
    assert.ok(res.includes('type="password"'), res);
    assert.ok(!res.includes('选择要访问的电脑'), '密码门前绝不能泄露机器列表');
  });

  test('POST 正确密码 + pick → 303，同时种门户 cookie 和路由 cookie，保留 token query', async () => {
    const res = utf8(await raw(post('pick=alpha&token=pin87654321&p=' + encodeURIComponent(PW))));
    assert.ok(res.includes('303 See Other'), res);
    assert.ok(res.includes(`dsh_relay_portal=${PORTAL_HASH}`), res);
    assert.ok(res.includes('dsh_relay_route=alpha'), res);
    assert.ok(res.includes('location: /?token=pin87654321'), res);
  });

  test('带门户 cookie 的 GET /_/ → 200 选择页', async () => {
    const res = utf8(await raw(`GET /_/ HTTP/1.1\r\nHost: r.test\r\nCookie: dsh_relay_portal=${PORTAL_HASH}\r\nConnection: close\r\n\r\n`));
    assert.ok(res.includes('200 OK'), res);
    assert.ok(res.includes('选择要访问的电脑'), res);
  });

  test('门户 cookie 错误 → 仍 401', async () => {
    const res = utf8(await raw(`GET /_/ HTTP/1.1\r\nHost: r.test\r\nCookie: dsh_relay_portal=${'0'.repeat(64)}\r\nConnection: close\r\n\r\n`));
    assert.ok(res.includes('401 Unauthorized'), res);
  });

  test('POST 错误密码 5 次 → 第 6 次 429 限速锁定', async () => {
    for (let i = 0; i < 5; i++) {
      const res = utf8(await raw(post('p=WRONG')));
      assert.ok(res.includes('401 Unauthorized'), `第 ${i + 1} 次应 401: ${res}`);
    }
    const res6 = utf8(await raw(post('p=WRONG')));
    assert.ok(res6.includes('429 Too Many Requests'), res6);
  });
});
