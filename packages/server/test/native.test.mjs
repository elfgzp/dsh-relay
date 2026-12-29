import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { createRelayServer } from '../src/server.mjs';

// Every test gets a real loopback HTTP upgrade bridge and a private registry.
async function setup(t, options = {}) {
  const clients = ['a', 'b', 'c'].map(id => ({
    id, token: 'test-current-' + id.repeat(20), registration: id.repeat(32),
    grace: [['test-former-' + id.repeat(20), Date.now() + 60_000]],
  }));
  const server = createRelayServer({
    host: '127.0.0.1', port: 0, allowInsecureSessionTest: true, clients,
    sessionPairs: [[clients[0].registration, clients[1].registration]], bindWaitMs: 600,
    adminPassword: 'local-test-only', tlsKey: '', tlsCert: '', ...options,
  });
  const { port } = await server.listen();
  const all = [];
  t.after(async () => {
    for (const ws of all) ws.terminate();
    await server.close();
  });
  function socket(path, id, headers = {}) {
    const scheme = server.insecure ? 'ws' : 'wss';
    const ws = new WebSocket(scheme + '://127.0.0.1:' + port + '/__relay/' + path, {
      ...(server.insecure ? {} : { ca: readFileSync(options.tlsCert) }),
      headers: { 'x-relay-token': clients.find(c => c.id === id).token, ...headers },
    });
    all.push(ws);
    const frames = [];
    ws.on('error', () => {});
    ws.on('message', (bytes, binary) => frames.push(binary ? bytes : JSON.parse(bytes)));
    ws.take = async (pick = () => true) => {
      for (let i = 0; i < 150; i++) {
        const n = frames.findIndex(pick);
        if (n !== -1) return frames.splice(n, 1)[0];
        if (ws.readyState === WebSocket.CLOSED) break;
        await delay(10);
      }
      assert.fail('Missing expected ' + path + ' frame');
    };
    return ws;
  }
  async function control(id, caps = {}, headers) {
    const ws = socket('ctl', id, headers);
    const hello = await ws.take();
    assert.equal(hello.sessionLink, 1);
    ws.send(JSON.stringify({ type: 'session-enable', version: 1, pluginVersion: '1.0.0',
      maintenance: 1, pairing: 1, native: 1, ...caps }));
    const snapshot = await ws.take(x => x.type === 'session-peers');
    return { id, ws, ...snapshot };
  }
  async function data(id, headers) {
    const ws = socket('data', id, { 'x-relay-native': '1', ...headers });
    await once(ws, 'open');
    return ws;
  }
  const open = (a, b, headers) => socket('native', a.id, {
    'x-relay-instance': a.instance, 'x-relay-target': b.id,
    'x-relay-target-instance': b.instance, ...headers,
  });
  return { clients, server, control, data, open };
}

async function refused(ws, status = 403) {
  const [, res] = await once(ws, 'unexpected-response');
  res.resume();
  assert.equal(res.statusCode, status);
}
const closed = ws => ws.readyState === WebSocket.CLOSED ? null : once(ws, 'close');

test('native binds one target, preserves binary chunks and leaves phone routing alone', async t => {
  const { server, control, data, open } = await setup(t);
  const a = await control('a');
  const legacy = await data('b', { 'x-relay-native': '0' });
  const target = await data('b'); // data is allowed to finish before its first ctl
  const b = await control('b');
  assert.equal(b.peers[0].native, true);
  const update = await a.ws.take(x => x.type === 'session-peers');
  assert.equal(update.peers[0].native, true);
  const source = open(a, b, { cookie: 'dsh_relay_route=c' });
  assert.deepEqual(await source.take(), { ready: 1 });
  const bound = await target.take();
  assert.equal(typeof bound.bind, 'number');
  assert.deepEqual(bound.native, { from: 'a', instance: a.instance, toInstance: b.instance });
  const bytes = Buffer.from([0, 255, 1, 2]);
  source.send(bytes);
  assert.deepEqual(await target.take(), bytes);
  target.send(Buffer.alloc(300_000, 9));
  assert.deepEqual(await source.take(), Buffer.alloc(300_000, 9));
  assert.equal(server.stats().phone, 0);
  assert.equal(server.stats().idle, 1);
  source.send('not binary');
  await Promise.all([closed(target), closed(source)]);
  assert.equal(legacy.readyState, WebSocket.OPEN);
});

test('native requires current auth, control generations, bilateral capability and pairing', async t => {
  const { clients, control, data, open } = await setup(t);
  const a = await control('a');
  const c = await control('c');
  for (const caps of [{ native: 0 }, { pairing: 0 }, { maintenance: 0 }]) {
    const old = await control('b', caps);
    assert(!old.peers.find(p => p.id === 'a').native);
    await refused(open(a, old));
    await refused(open(old, a));
  }
  const b = await control('b');
  assert(!b.peers.find(p => p.id === 'c').native);
  await refused(open(a, b, { 'x-relay-token': clients[0].grace[0][0] }));
  await refused(open(a, b, { 'x-relay-instance': c.instance }));
  await refused(open(a, b, { 'x-relay-target-instance': c.instance }));
  await refused(open(a, a));
  await refused(open(c, b));
  const late = open(a, b);
  await once(late, 'open');
  const d = await data('b');
  assert.deepEqual(await late.take(), { ready: 1 });
  assert.equal((await d.take()).native.from, a.id);
});

test('native refuses plaintext transport even with control and token headers', async t => {
  const { open } = await setup(t, { allowInsecureSessionTest: false });
  await refused(open({ id: 'a', instance: 'a' }, { id: 'b', instance: 'b' }));
});

test('TLS-only production path handles the last response before closing the target', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-native-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tlsCert = join(dir, 'relay.crt'), tlsKey = join(dir, 'relay.key'), conf = join(dir, 'test.cnf');
  writeFileSync(conf, '[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nsubjectAltName=IP:127.0.0.1\n');
  execFileSync('openssl', ['req', '-new', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-config', conf, '-subj', '/CN=localhost', '-keyout', tlsKey, '-out', tlsCert], { stdio: 'ignore' });
  const { control, data, open } = await setup(t, { tlsKey, tlsCert, allowInsecureSessionTest: false });
  const a = await control('a'), b = await control('b');
  const target = await data('b'), source = open(a, b);
  assert.deepEqual(await source.take(), { ready: 1 });
  assert.equal((await target.take()).native.toInstance, b.instance);
  const body = Buffer.alloc(1024 * 1024, 7);
  target.send(body);
  target.close();
  assert.deepEqual(await source.take(), body);
  await closed(source);
});

test('native does not consume grace-authorized or previous-generation data connections', async t => {
  const { clients, control, data, open } = await setup(t);
  const grace = { 'x-relay-token': clients[1].grace[0][0] };
  const a = await control('a');
  const old = await control('b', {}, grace);
  assert(!old.peers[0].native);
  await refused(open(a, old));
  await control('b');
  const stale = await data('b');
  const b = await control('b');
  await closed(stale);
  const legacy = await data('b', grace);
  const live = await data('b');
  const source = open(a, b);
  assert.deepEqual(await source.take(), { ready: 1 });
  assert.equal((await live.take()).native.toInstance, b.instance);
  assert.equal(legacy.readyState, WebSocket.OPEN);
});

test('native bounds waiting requests and leaves capacity in the other direction', async t => {
  const { control, data, open } = await setup(t, { bindWaitMs: 5_000 });
  const a = await control('a'), b = await control('b');
  const waiting = Array.from({ length: 24 }, () => open(a, b));
  await Promise.all(waiting.map(ws => once(ws, 'open')));
  await refused(open(a, b), 429);
  const d = await data('a'), back = open(b, a);
  assert.deepEqual(await back.take(), { ready: 1 });
  assert.equal((await d.take()).native.from, 'b');
  b.ws.close();
  await Promise.all([...waiting, back, d].map(closed));
});

test('control replacement, unpair and disconnect close bound and awaiting native channels', async t => {
  const { control, data, open } = await setup(t);
  const a = await control('a');
  const b = await control('b');
  const d = await data('b');
  const one = open(a, b);
  assert.deepEqual(await one.take(), { ready: 1 });
  const next = await control('b');
  await Promise.all([closed(one), closed(d)]);
  await refused(open(a, b));
  const waiting = open(a, next);
  await once(waiting, 'open');
  a.ws.close();
  await closed(waiting);
  const renewed = await control('a');
  const d2 = await data('a');
  const two = open(next, renewed);
  assert.deepEqual(await two.take(), { ready: 1 });
  renewed.ws.send(JSON.stringify({ type: 'session-pair', nonce: '1'.repeat(32),
    request: { op: 'unpair', target: 'b', registration: next.registration } }));
  assert((await renewed.ws.take(m => m.type === 'session-pair-result')).result.ok);
  await Promise.all([closed(two), closed(d2)]);
  await refused(open(next, renewed));
});
