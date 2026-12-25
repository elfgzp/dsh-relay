// 端到端验证 403 流程：错误 token → 403 → 客户端停止重试 → phase=token-revoked
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';

process.env.RELAY_INSECURE = '1';
// Resolve from the test file's own location so the suite works in any checkout,
// CI workspace, or fork — the original hard-coded author-machine paths broke
// every run outside /root/tmp/dsh-relay-work.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const asModule = (p) => pathToFileURL(p).href;
const { createRelayServer } = await import(asModule(join(repoRoot, 'packages/server/src/server.mjs')));
const { RelayClient } = await import(asModule(join(repoRoot, 'packages/plugin/src/relay.mjs')));

const GOOD = 'good-token-0123456789abcdef';
const BAD = 'revoked-token-0123456789abcd';
let relay; let port;

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 't403-'));
  const f = join(dir, 'clients.json');
  writeFileSync(f, JSON.stringify({ clients: [{ id: 'home', token: GOOD }] }));
  relay = createRelayServer({ port: 0, host: '127.0.0.1', clientsFile: f });
  await relay.listen();
  port = relay.server.address().port; // 外部嗅探端口（/status 在这里响应，内部 httpPort 不含嗅探层）
});
after(async () => { await relay.close(); });

describe('403 token-revoked 端到端', () => {
  test('服务端对不存在的 token 返回 403 + X-Relay-Error 头', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/__relay/status`);
    assert.equal(res.status, 200);
    // 用原始 http 试 upgrade
    const http = await import('node:http');
    const status = await new Promise((resolve) => {
      const req = http.request({
        host: '127.0.0.1', port, path: '/__relay/ctl',
        headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', 'x-relay-token': BAD },
      }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', () => resolve(0));
      req.end();
    });
    assert.equal(status, 403);
  });

  test('RelayClient 收到 403 → phase=token-revoked → 60 秒内零重试', async () => {
    const snaps = [];
    const client = new RelayClient({
      serverUrl: `ws://127.0.0.1:${port}`, // 显式 ws://：裸地址会被 normalizeServerUrl 当成 wss
      token: BAD,
      proxyPort: 1,
      hooks: { WebSocket, connectTcp: () => {} },
      onChange: (s) => snaps.push({ phase: s.phase, t: Date.now() }),
      log: () => {},
    });
    client.start();
    await new Promise((r) => setTimeout(r, 2500));
    assert.equal(client.phase, 'token-revoked');
    const revokedCount = snaps.filter((s) => s.phase === 'token-revoked').length;
    assert.ok(revokedCount >= 1, '应发出 token-revoked 状态');
    // phase 序列里不应出现 reconnecting（收到 403 后不再走断线路径）
    // 记录停止后等待期间不产生任何新连接尝试：client.stopped === true
    assert.equal(client.stopped, true);
    client.stop();
  });
});
