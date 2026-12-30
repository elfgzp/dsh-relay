import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createRelayService } from '../src/service.mjs';
import { apply } from '../src/index.js';
import { createRelayServer } from '../../server/src/server.mjs';
import { redactStatus } from '../client/api.js';

const home = mkdtempSync(join(tmpdir(), 'relay-tls-'));
const caFile = join(home, 'test.crt');
const key = join(home, 'test.key');
const ticket = 'local-registration';
const digest = createHash('sha256').update(ticket).digest('hex');
const earlierHome = process.env.DSH_HOME;
before(() => {
  process.env.DSH_HOME = home;
  mkdirSync(join(home, 'dsh-relay'));
  // A throw-away identity for the local HTTPS fixture. No committed key material.
  const conf = join(home, 'localhost.cnf');
  writeFileSync(conf, '[req]\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\n[ext]\nsubjectAltName=IP:127.0.0.1\n');
  execFileSync('openssl', ['req','-new','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-config',conf,'-subj','/CN=localhost','-keyout',key,'-out',caFile], { stdio: 'ignore' });
});
after(() => {
  if (earlierHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = earlierHome;
  rmSync(home, { recursive: true, force: true });
});
async function listen(t, server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return '127.0.0.1:' + server.address().port;
}
async function secure(t, respond) {
  return 'https://' + await listen(t, https.createServer({ cert: readFileSync(caFile), key: readFileSync(key) }, respond));
}
function fixture(t, cfg, extra = {}) {
  const service = createRelayService({
    home, dshPort: 1, port: 0, getLanEnabled: () => false,
    getRelayConfig: () => cfg, ...extra,
  });
  t.after(() => service.dispose());
  return service;
}

test('host CA covers both HTTPS requests and keeps the request id private', async t => {
  const calls = [];
  const url = await secure(t, (req, res) => {
    calls.push(req.url);
    res.end(JSON.stringify(req.url.endsWith('/poll') ? { status: 'pending' } : { ok: true, requestId: ticket }));
  });
  const service = fixture(t, { url, caFile });
  await service.enroll(url + '/');
  for (let i = 0; i < 40 && calls.length < 2; i++) await delay(10);
  assert.deepEqual(calls, ['/__relay/enroll', '/__relay/enroll/poll']);
  const state = service.enrollState();
  assert.equal(state.phase, 'pending');
  assert.equal(state.fingerprint, digest);
  assert.equal(state.online, false);
  const status = await service.status();
  assert.equal(status.enroll.fingerprint, digest);
  assert.equal(status.relayConfig.customCa, true);
  for (const x of [state, status]) {
    assert.equal(JSON.stringify(x).includes(caFile), false);
    assert.equal(JSON.stringify(x).includes(ticket), false);
  }
  service.enrollCancel();
  assert.equal(service.enrollState().phase, 'idle');
});

test('trust stays at the configured HTTPS base and never follows redirects', async t => {
  let redirected = 0;
  const other = await secure(t, (req, res) => { redirected++; res.end('{}'); });
  const cfg = { url: '', caFile };
  cfg.url = await secure(t, (req, res) => { res.writeHead(307, { location: other }); res.end(); });
  const service = fixture(t, cfg);
  await service.enroll(cfg.url);
  assert.equal(service.enrollState().phase, 'error');
  for (const dest of [other, cfg.url + '/else', cfg.url.replace('https:', 'http:')]) {
    await assert.rejects(service.enroll(dest), /CA/);
  }
  assert.equal(redirected, 0);
  const noCustom = fixture(t, { url: other });
  await noCustom.enroll(other);
  assert.equal(noCustom.enrollState().phase, 'error');
  assert.equal(redirected, 0);
});

test('bad CA paths do not appear in status or silently use system defaults', async t => {
  const cfg = { caFile: join(home, 'missing.crt'), url: 'https://127.0.0.1:1', token: 'fixture-only' };
  const service = fixture(t, cfg);
  await assert.rejects(service.enroll(cfg.url), e => /CA/.test(e.message) && !e.message.includes(home));
  await assert.rejects(service.startRelay(), e => /CA/.test(e.message) && !e.message.includes(home));
  assert.equal(JSON.stringify(redactStatus({ relayConfig: cfg })).includes(home), false);
});

test('LAN changes only rebind the main listener, keeping the relay inlet on loopback', async t => {
  const service = fixture(t, {});
  const p = await service.startProxy();
  const local = p.inlet.address().port;
  assert.equal(p.server.address().address, '127.0.0.1');
  await service.rebindLan(true);
  assert.equal(p.server.address().address, '0.0.0.0');
  await service.rebindLan(false);
  assert.equal(p.server.address().address, '127.0.0.1');
  assert.equal(p.inlet.address().port, local);
  assert.equal(p.inlet.address().address, '127.0.0.1');
  assert.equal('tunnelInlet' in p || 'tunnelPort' in p, false);
});

test('minimal enrollment RPC does not request PIN status, change CA or retarget trust', async t => {
  const cfg = { relayUrl: 'https://localhost:8443', relayCaFile: caFile, lanEnabled: false };
  const file = join(home, 'dsh-relay/settings.json');
  writeFileSync(file, JSON.stringify(cfg));
  const state = { phase: 'pending', detail: 'waiting', fingerprint: digest, serverUrl: cfg.relayUrl, online: false };
  const service = {
    startProxy: async () => ({}), restoreIfNeeded: () => {}, dispose() {},
    enrollState: () => state, enroll: async () => {},
    status() { throw Error('full status not requested'); },
  };
  const call = await pluginRpc(t, service);
  assert.deepEqual(await call('relay.enrollState'), { ok: true, value: state });
  assert.deepEqual(await call('relay.enroll', { url: cfg.relayUrl, redacted: true }), { ok: true, value: state });
  assert.equal((await call('relay.setConfig', { caFile: '/example.pem' })).ok, false);
  assert.equal((await call('relay.setConfig', { url: 'https://relay.example' })).ok, false);
  assert.deepEqual(JSON.parse(readFileSync(file)), cfg);
});

async function pluginRpc(t, service) {
  let route; let dispose;
  apply({ webServer: { port: 1, register(r) { route = r; } }, effect(fn) { dispose = fn(); }, logger: () => ({ info() {}, error() {}, warn() {} }) }, {}, { port: 0, home, service });
  t.after(() => dispose());
  const rpc = await listen(t, http.createServer((req, res) => route.handler(req, res, { principal: { kind: 'owner' } })));
  async function call(method, payload = {}) {
    const res = await fetch('http://' + rpc + '/dsh-relay/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'test', method, payload }),
    });
    return (await res.json()).result;
  }
  return call;
}

test('preconfigured profile: DSH RPC → trusted HTTPS → approval → WSS, without enabling LAN', async t => {
  const file = join(home, 'dsh-relay/settings.json');
  const clientsFile = join(home, 'clients.json');
  writeFileSync(clientsFile, JSON.stringify({ clients: [] }));
  const adminPassword = 'fixture-only-test-admin';
  const relay = createRelayServer({
    host: '127.0.0.1', port: 0, tlsCert: caFile, tlsKey: key,
    clientsFile, settingsFile: join(home, 'admin.json'), adminPassword,
  });
  const address = await relay.listen();
  assert.equal(relay.insecure, false);
  const url = 'https://127.0.0.1:' + address.port;
  const config = {
    relayUrl: url, relayCaFile: caFile, relayEnabled: false,
    lanEnabled: false, lanAuthEnabled: true, mode: 'relay',
  };
  writeFileSync(file, JSON.stringify(config));
  const call = await pluginRpc(t);
  t.after(() => relay.close());
  const initial = await call('relay.enrollState');
  assert.deepEqual(initial.value, { phase: 'idle', detail: '', serverUrl: url, fingerprint: null, configured: false, online: false });
  const started = await call('relay.enroll', { url, redacted: true });
  assert.equal(started.value.phase, 'pending');
  assert.equal((await call('relay.enroll', { url, redacted: true })).ok, false);
  const admin = 'http://127.0.0.1:' + relay._internals.state.httpPort + '/__relay/admin/api';
  const session = await fetch(admin + '/login', { method: 'POST', body: JSON.stringify({ password: adminPassword }) });
  const cookie = session.headers.get('set-cookie').split(';')[0];
  const list = await (await fetch(admin + '/enroll/list', { headers: { cookie } })).json();
  assert.equal(list.pending[0].fingerprint, started.value.fingerprint);
  const checkIdentity = identity => {
    assert.ok(identity.hostname && identity.os);
    assert.deepEqual(identity.macs, []);
    assert.deepEqual(identity.ips, []);
  };
  checkIdentity(list.pending[0].info);
  const accepted = await fetch(admin + '/enroll/approve', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ requestId: list.pending[0].id, clientId: 'test-client' }),
  });
  assert.equal((await accepted.json()).ok, true);
  let state;
  for (let i = 0; i < 120; i++) {
    state = (await call('relay.enrollState')).value;
    if (state.online) break;
    await delay(100);
  }
  assert.deepEqual(state, { phase: 'done', detail: state.detail, serverUrl: url, fingerprint: null, configured: true, online: true });
  const final = JSON.parse(readFileSync(file));
  assert.ok(final.relayToken.length >= 16);
  assert.equal(final.relayRedactNetwork, true);
  for (const [key, value] of Object.entries({ ...config, relayEnabled: true })) assert.equal(final[key], value);
  const cfg = (await call('relay.status')).value.relayConfig;
  assert.deepEqual(cfg, { url, tokenSet: true, customCa: true });
  assert.equal((await call('relay.enroll', { url, redacted: true })).ok, false);
  assert.equal((await call('relay.stop')).ok, true);
  const offline = await call('relay.enrollState');
  assert.equal(offline.value.configured, true);
  assert.equal(offline.value.online, false);
  assert.equal((await call('relay.enroll', { url, redacted: true })).ok, false);
  // Clear the server's enrollment snapshot. Only a new WSS info frame can fill it.
  const sessionState = relay._internals.sessions.get('test-client');
  sessionState.identity = null;
  assert.equal((await call('relay.start', { confirm: true })).ok, true);
  for (let i = 0; i < 50 && !sessionState.identity; i++) await delay(50);
  checkIdentity(sessionState.identity);
  assert.equal((await call('relay.stop')).ok, true);
  const manual = await call('relay.enroll', { url });
  assert.equal(manual.value.enroll.phase, 'pending');
  assert.equal((await call('relay.enroll.cancel', { redacted: true })).value.phase, 'idle');
  assert.equal(JSON.parse(readFileSync(file)).relayToken === final.relayToken, true);
});

test('a pending assisted enrollment cannot replace settings added before the approval arrives', async t => {
  let finish;
  const cfg = { url: 'https://relay.example' };
  let saves = 0;
  const service = fixture(t, cfg, {
    saveRelayConfig: () => { saves++; },
    getRelayFetch: async (url, opts) => {
      assert.equal(opts.redirect, 'error');
      if (!url.endsWith('/poll')) return Response.json({ ok: true, requestId: ticket });
      return new Promise(resolve => { finish = resolve; });
    },
  });
  await service.enroll(cfg.url, '', { onlyIfUnconfigured: true });
  cfg.token = 'manual-authorization';
  finish(Response.json({ status: 'approved', token: 'new-authorization' }));
  await delay(20);
  assert.equal(saves, 0);
  assert.equal(service.enrollState().configured, true);
  assert.equal(service.enrollState().phase, 'error');
});
