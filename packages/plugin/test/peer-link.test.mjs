// Loopback-only fixture with independent authenticated control connections.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createRelayServer } from '../../server/src/server.mjs';
import { RelayClient } from '../src/relay.mjs';

const ok = (value) => ({ ok: true, value });
const echo = async ({ body }) => ok(body);
const list = { op: 'list' };
const peer = (client, id) => client.sessionPeers()?.peers.find((p) => p.id === id);

async function until(condition) {
  for (let i = 0; i < 300; i++) {
    if (condition()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for the test relay');
}

async function network(t, enable = true) {
  const clients = ['one', 'two', 'three', 'legacy'].map((id) => ({ id, token: randomBytes(20).toString('hex') }));
  const server = createRelayServer({
    host: '127.0.0.1', port: 0, clients, adminPassword: randomBytes(18).toString('hex'),
    tlsKey: '', tlsCert: '', allowInsecureSessionTest: enable,
  });
  const { port } = await server.listen();
  const all = [];
  t.after(async () => {
    for (const client of all) client.stop();
    await server.close();
  });
  return (id, onSessionRequest, hooks = {}) => {
    const client = new RelayClient({
      serverUrl: 'ws://127.0.0.1:' + port, token: clients.find((row) => row.id === id).token,
      onSessionRequest, hooks: { allowInsecureSessionTest: true, ...hooks },
    });
    all.push(client);
    client.start();
    return client;
  };
}

test('control loss cannot offer stale peers for full-page navigation', t => {
  const client = new RelayClient({serverUrl:'https://relay.example',token:'test-only',proxyPort:1});
  t.after(()=>client.dispose());
  client.stopped = false;
  client.peers = {self:'a',peers:[{id:'b',online:true}]};
  client.server = {peers:client.peers};
  client._ctlFail(new Error('test disconnect'));
  assert.equal(client.peers,null);
  assert.equal(client.server,null);
});

test('discovery is opt-in, preserves legacy peers and routes only to the requested instance', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo);
  const b = connect('two', async ({ from, instance, body }) => body.op === 'cancel'
    ? { ok: false, code: 'DENIED' } : ok({ from, instance, body }));
  const c = connect('three', echo);
  const legacy = connect('legacy');
  await until(() => a.sessionPeers()?.peers.length === 2 && peer(b, 'one') && legacy.peers?.peers.length === 4);
  assert.equal(legacy.sessionPeers(), null);
  assert.equal(peer(a, 'legacy'), undefined);
  assert.equal(peer(a, 'one'), undefined);
  const { self, instance } = a.sessionPeers();
  assert.equal(self, 'one');
  const target = peer(a, 'two');
  assert.deepEqual(target, { id: 'two', instance: b.sessionPeers().instance });
  const others = [];
  for (const client of [legacy, c]) client.ctl.on('message', frame => others.push(String(frame)));
  for (const op of ['catalog', 'list', 'create', 'send', 'read']) {
    const body = { op, text: 'private-test-body' };
    assert.deepEqual(await a.requestSession({ ...target, body }), ok({ from: self, instance, body }));
  }
  assert.deepEqual(await a.requestSession({ ...target, body: { op: 'cancel' } }), { ok: false, code: 'DENIED' });
  assert.ok(!others.some(frame => frame.includes('private-test-body')));
  assert.ok(!JSON.stringify(a.snapshot()).includes('private-test-body'));
  assert.deepEqual(await b.requestSession({ ...peer(b, 'one'), body: list }), ok(list));
});

test('plaintext is disabled by default on either end even on loopback', async (t) => {
  for (const enabled of [false, true]) {
    const connect = await network(t, enabled);
    const a = connect('one', echo, { allowInsecureSessionTest: !enabled });
    await until(() => a.peers?.self === 'one');
    await delay(20); // Also wait for an unexpected capability announcement.
    assert.equal(a.sessionPeers(), null);
    await assert.rejects(a.requestSession({ id: 'two', instance: 'bad', body: list }));
  }
});

test('rejects invalid operations, sizes, handler exceptions and expired calls', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo, { sessionTimeoutMs: 350 });
  const seen = [];
  const b = connect('two', async ({ body }) => {
    seen.push(body.op);
    if (body.op === 'read') return ok('界'.repeat(90000));
    if (body.op === 'create') throw new Error('private failure detail');
    if (body.op === 'send') await delay(600);
    return ok(null);
  });
  await until(() => peer(a, 'two'));
  const target = peer(a, 'two');
  const request = body => a.requestSession({ ...target, body });
  await assert.rejects(request({ op: 'other' }), { code: 'SESSION_INVALID' });
  await assert.rejects(request({ op: 'send', text: '界'.repeat(6000) }), { code: 'SESSION_TOO_LARGE' });
  await assert.rejects(request({ op: 'read' }), { code: 'SESSION_TOO_LARGE' });
  await assert.rejects(request({ op: 'create' }), { message: 'SESSION_HANDLER_FAILED' });
  await assert.rejects(request({ op: 'send' }), { code: 'SESSION_TIMEOUT' });
  assert.deepEqual(await request(list), ok(null));
  assert.deepEqual(seen, ['read', 'create', 'send', 'list']);
  assert.ok(peer(b, 'one'));
});

test('an unrelated control cannot answer a pending call or impersonate its source', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo);
  const gate = Promise.withResolvers();
  const b = connect('two', async ({ from, instance }) => { await gate.promise; return ok({ from, instance }); });
  const c = connect('three', echo);
  await until(() => peer(a, 'two') && peer(c, 'one'));
  let ticket;
  b.ctl.on('message', raw => {
    const msg = JSON.parse(String(raw));
    if (msg.type === 'session-invoke') ticket = msg.ticket;
  });
  const pending = a.requestSession({ ...peer(a, 'two'), body: list, from: 'three' });
  await until(() => ticket);
  c.ctl.send(JSON.stringify({ type: 'session-reply', ticket, result: ok('unrelated') }));
  await c.requestSession({ ...peer(c, 'one'), body: list });
  gate.resolve();
  assert.deepEqual(await pending, ok({ from: 'one', instance: a.sessionPeers().instance }));
});

test('relay enforces source and target bindings and request limits independently of the caller', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo);
  const received = [];
  connect('two', async (msg) => { received.push(msg); return ok(null); });
  await until(() => peer(a, 'two'));
  const target = peer(a, 'two');
  const responses = new Map();
  a.ctl.on('message', frame => {
    const msg = JSON.parse(String(frame));
    if (msg.type === 'session-return') responses.set(msg.nonce, msg);
  });
  async function call(fields) {
    const nonce = randomBytes(16).toString('hex');
    a.ctl.send(JSON.stringify({ type: 'session-request', nonce, ...target, ...fields }));
    await until(() => responses.has(nonce));
    return responses.get(nonce);
  }
  assert.equal((await call({ body: { op: 'unknown' } })).error, 'SESSION_INVALID');
  assert.equal((await call({ body: { op: 'send', text: '界'.repeat(6000) } })).error, 'SESSION_TOO_LARGE');
  assert.equal((await call({ instance: 'stale', body: list })).error, 'SESSION_OFFLINE');
  assert.equal((await call({ id: 'one', instance: a.sessionPeers().instance, body: list })).error, 'SESSION_OFFLINE');
  assert.deepEqual((await call({ from: 'three', body: list })).result, ok(null));
  assert.deepEqual(received, [{ from: 'one', instance: a.sessionPeers().instance, body: list }]);
});

test('replacement, stale handles and disconnects fail closed without replay', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo);
  const gate = Promise.withResolvers();
  let calls = 0;
  const b = connect('two', async () => { calls++; await gate.promise; return ok('late'); });
  await until(() => peer(a, 'two'));
  const old = peer(a, 'two');
  const pending = assert.rejects(a.requestSession({ ...old, body: list }), { code: 'SESSION_OFFLINE' });
  await until(() => calls === 1);
  const replacement = connect('two', echo);
  await pending;
  b.stop();
  gate.resolve();
  await until(() => peer(a, 'two') && peer(a, 'two').instance !== old.instance);
  await assert.rejects(a.requestSession({ ...old, body: list }), { code: 'SESSION_OFFLINE' });
  const current = peer(a, 'two');
  assert.deepEqual(await a.requestSession({ ...current, body: list }), ok(list));
  replacement.stop();
  await until(() => !peer(a, 'two'));
  await assert.rejects(a.requestSession({ ...current, body: list }), { code: 'SESSION_OFFLINE' });
  assert.equal(calls, 1);
});

test('caps simultaneous work and rejects pending requests when stopped', async (t) => {
  const connect = await network(t);
  const a = connect('one', echo);
  const gate = Promise.withResolvers();
  let calls = 0;
  connect('two', async () => { calls++; await gate.promise; return ok(null); });
  await until(() => peer(a, 'two'));
  const ask = () => a.requestSession({ ...peer(a, 'two'), body: list });
  const pending = Array.from({ length: 8 }, () => assert.rejects(ask(), { code: 'SESSION_DISCONNECTED' }));
  await assert.rejects(ask(), { code: 'SESSION_BUSY' });
  await until(() => calls === 8);
  a.stop();
  assert.equal(a.sessionPeers(), null);
  await Promise.all(pending);
  gate.resolve();
});
