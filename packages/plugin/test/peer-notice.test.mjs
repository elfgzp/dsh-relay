import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createRelayServer } from '../../server/src/server.mjs';
import { RelayClient } from '../src/relay.mjs';

const secret = () => randomBytes(24).toString('hex');
const peer = (client, id) => client.sessionPeers()?.peers.find(row => row.id === id);
const registry = () => ['one', 'two', 'old'].map(id => ({ id, token: secret() }));

async function until(predicate) {
  for (let i = 0; i < 300; i++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail('relay did not settle');
}

async function setup(t, file = '') {
  const clients = file ? null : registry();
  const password = secret();
  const server = createRelayServer({
    host: '127.0.0.1', port: 0, clients, clientsFile: file, settingsFile: '',
    adminPassword: password, tlsCert: '', tlsKey: '', allowInsecureSessionTest: true, rotateDays: 0,
  });
  const { port } = await server.listen();
  const base = 'http://127.0.0.1:' + port;
  const all = [];
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    for (const c of all) c.stop();
    await server.close();
  }
  t.after(close);
  const received = [];
  function connect(id, version = '0.8.0-rc.2') {
    const rows = clients ?? JSON.parse(readFileSync(file, 'utf8')).clients;
    const c = new RelayClient({
      serverUrl: base, token: rows.find(row => row.id === id).token,
      identity: version ? { version } : null, hooks: { allowInsecureSessionTest: true },
      onSessionRequest: async msg => { received.push(msg); return { ok: true, value: 'received' }; },
    });
    all.push(c);
    c.start();
    return c;
  }
  let cookie;
  async function admin(path, data) {
    const res = await fetch(base + '/__relay/admin/api/' + path, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie ?? '', connection: 'close' },
      body: JSON.stringify(data),
    });
    if (!cookie) cookie = res.headers.get('set-cookie')?.split(';')[0];
    assert.equal(res.status, 200);
    await res.json();
  }
  return { connect, received, close, admin, login: () => admin('login', { password }) };
}

test('only maintenance peers see registration and version, and notices are fixed and rate limited', async t => {
  const { connect, received } = await setup(t);
  const a = connect('one'), b = connect('two'), old = connect('old', '');
  await until(() => a.sessionPeers()?.peers.length === 2 && peer(old, 'two') && peer(b, 'one'));
  const target = peer(a, 'two');
  assert.match(a.sessionPeers().registration, /^[a-f0-9]{32}$/);
  assert.equal(target.registration, b.sessionPeers().registration);
  assert.notEqual(target.registration, target.instance);
  assert.equal(target.maintenance, true);
  assert.equal(target.version, '0.8.0-rc.2');
  assert.deepEqual(peer(old, 'two'), { id: 'two', instance: target.instance });
  assert.equal(old.sessionPeers().registration, undefined);
  assert.equal(peer(a, 'old').maintenance, undefined);
  assert.equal(JSON.stringify(a.peers).includes(target.registration), false);
  for (const op of ['updateNotice', 'accessRequest']) {
    await assert.rejects(a.requestSession({ ...peer(a, 'old'), body: { op } }), { code: 'SESSION_INVALID' });
    await assert.rejects(a.requestSession({ ...target, body: { op, version: '1.0.0' } }), { code: 'SESSION_INVALID' });
    assert.deepEqual(await a.requestSession({ ...target, body: { op } }), { ok: true, value: 'received' });
    await assert.rejects(a.requestSession({ ...target, body: { op } }), { code: 'SESSION_BUSY' });
  }
  assert.deepEqual(received.map(r => r.body), [{ op: 'updateNotice' }, { op: 'accessRequest' }]);
  b.stop();
  await until(() => !peer(a, 'two'));
  const replacement = connect('two', '0.8.1');
  await until(() => peer(a, 'two') && peer(replacement, 'one'));
  const next = peer(a, 'two');
  assert.equal(next.registration, target.registration);
  assert.notEqual(next.instance, target.instance);
  assert.equal(next.version, '0.8.1');
  await assert.rejects(a.requestSession({ ...next, body: { op: 'accessRequest' } }), { code: 'SESSION_BUSY' });
  await a.requestSession({ ...next, body: { op: 'list' } });
});

test('relay enforces notice shape and opt-in on both connections', async t => {
  const { connect, received } = await setup(t);
  const a = connect('one'), b = connect('two'), old = connect('old', '');
  await until(() => a.sessionPeers()?.peers.length === 2 && peer(old, 'one') && peer(b, 'one'));
  async function invalid(client, id, body) {
    const nonce = randomBytes(16).toString('hex');
    let reply;
    client.ctl.on('message', raw => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'session-return' && msg.nonce === nonce) reply = msg;
    });
    client.ctl.send(JSON.stringify({ type: 'session-request', nonce, id, instance: peer(client, id).instance, body }));
    await until(() => reply);
    assert.equal(reply.error, 'SESSION_INVALID');
  }
  for (const op of ['updateNotice', 'accessRequest']) {
    await invalid(a, 'two', { op, url: 'unused' });
    await invalid(a, 'old', { op });
    await invalid(old, 'one', { op });
  }
  assert.equal(received.length, 0);
});

test('legacy file is untouched on startup; normal writes preserve registration until removal', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-notice-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'clients.json');
  const initial = JSON.stringify({ clients: registry() });
  writeFileSync(file, initial, { mode: 0o600 });
  const first = await setup(t, file);
  const a = first.connect('one');
  await until(() => a.sessionPeers());
  const registration = a.sessionPeers().registration;
  assert.match(registration, /^[a-f0-9]{32}$/);
  assert.ok(readFileSync(file, 'utf8') === initial);
  await first.login();
  await first.admin('clients/rotate', { id: 'one' });
  const row = () => JSON.parse(readFileSync(file, 'utf8')).clients.find(c => c.id === 'one');
  assert.equal(row().registration, registration);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0);
  await first.close();
  const second = await setup(t, file);
  const b = second.connect('one');
  await until(() => b.sessionPeers());
  assert.equal(b.sessionPeers().registration, registration);
  b.stop();
  await second.login();
  await second.admin('clients/remove', { id: 'one' });
  await second.admin('clients/add', { id: 'one' });
  assert.match(row().registration, /^[a-f0-9]{32}$/);
  assert.notEqual(row().registration, registration);
  await second.close();
  const saved = row().registration;
  const cli = fileURLToPath(new URL('../../server/src/server.mjs', import.meta.url));
  execFileSync(process.execPath, [cli, 'add-client', file, 'cli'], { stdio: 'ignore' });
  const added = JSON.parse(readFileSync(file, 'utf8')).clients.find(c => c.id === 'cli');
  assert.match(added.registration, /^[a-f0-9]{32}$/);
  assert.equal(row().registration, saved);
});
test('offline registry migration keeps every field and is idempotent', t=>{
 const dir=mkdtempSync(join(tmpdir(),'relay-records-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'old.json');
 const before={extra:true, clients:registry()};
 writeFileSync(file,JSON.stringify(before));
 const command=[fileURLToPath(new URL('../../server/src/server.mjs',import.meta.url)), 'init-registrations',file];
 const output=execFileSync(process.execPath,command,{encoding:'utf8'});
 const data=readFileSync(file,'utf8');
 const after=JSON.parse(data);
 assert.equal(new Set(after.clients.map(c=>c.registration)).size,before.clients.length);
 for(const c of after.clients){
   assert(!output.includes(c.token));
   assert.match(c.registration,/^[0-9a-f]{32}$/);
   delete c.registration;
 }
 assert.deepEqual(after,before);
 execFileSync(process.execPath,command);
 assert.equal(readFileSync(file,'utf8'),data);
});
