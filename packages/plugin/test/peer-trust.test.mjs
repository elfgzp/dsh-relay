// Authenticated relay with isolated, ephemeral client records. No deployed profiles.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { createRelayServer } from '../../server/src/server.mjs';
import { RelayClient } from '../src/relay.mjs';

const secret = () => randomBytes(24).toString('hex');
const peer = (c, id) => c.sessionPeers()?.peers.find(p => p.id === id);
const route = 'clients/unpair';

async function until(check) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await delay(10);
  }
  assert.fail('timed out waiting for control-channel state');
}

// Version one maintenance peer, before mutual sessions support.
class PreviousClient extends WebSocket {
  send(data, ...args) {
    if (typeof data === 'string' && data.includes('session-enable')) {
      const frame = JSON.parse(data);
      delete frame.pairing;
      data = JSON.stringify(frame);
    }
    return super.send(data, ...args);
  }
}

async function fixture(t, previous) {
  const dir = mkdtempSync(join(tmpdir(), 'peer-trust-'));
  const file = join(dir, 'registry.json');
  writeFileSync(file, JSON.stringify(previous ?? {extra:42,clients:[
    {id:'a', token:secret(), pairing:true},
    {id:'b', token:secret(), pairing:'true'},
    {id:'legacy', token:secret(), pairing:true},
  ]}), {mode:0o600});
  const rows = () => JSON.parse(readFileSync(file,'utf8')).clients;
  const password = secret();
  const server = createRelayServer({
    host:'127.0.0.1', port:0, clientsFile:file, adminPassword:password, settingsFile:'',
    allowInsecureSessionTest:true, tlsKey:'', tlsCert:'', rotateDays:0, enrollCode:'',
  });
  const {port} = await server.listen();
  const base = 'http://127.0.0.1:' + port;
  const clients = [];
  t.after(async () => {
    for (const c of clients) c.stop();
    await server.close();
    rmSync(dir, {recursive:true,force:true});
  });
  let cookie;
  async function request(path, body, expected = 200) {
    const enroll = path === 'enroll';
    const response = await fetch(base + '/__relay/' + (enroll ? '' : 'admin/api/') + path, {
      method:body ? 'POST' : 'GET',
      headers:{'content-type':'application/json', cookie:enroll ? '' : cookie ?? '', connection:'close'},
      body:body && JSON.stringify(body),
    });
    if (path === 'login') cookie = response.headers.get('set-cookie').split(';')[0];
    assert.equal(response.status, expected);
    return response.json();
  }
  function connect(id, handler = async () => ({ok:true,value:null})) {
    const c = new RelayClient({
      serverUrl:base, token:rows().find(r => r.id === id).token,
      identity:{version:'0.9.0',pairing:true}, onSessionRequest:handler,
      hooks:{allowInsecureSessionTest:true, WebSocket:id === 'legacy' ? PreviousClient : WebSocket},
    });
    clients.push(c);
    c.start();
    return c;
  }
  return {request,connect,rows,snapshot:()=>JSON.parse(readFileSync(file,'utf8')),login:() => request('login',{password})};
}

async function joinGroup(a,b){
  const issued=await b.pairDevice({op:'generate'});
  assert.equal(issued.ok,true);
  assert.ok(/^\d{8}$/.test(issued.value.code));
  const code=issued.value.code.slice(0,4)+'-'+issued.value.code.slice(4);
  const reply=await a.pairDevice({op:'connect',code,target:b.sessionPeers().self});
  assert.equal(reply.ok,true);
  assert.equal(reply.value.connected,b.sessionPeers().self);
}

test('only negotiated clients can pair, code stays off public snapshots, and pairing survives restart',async t=>{
  const {connect,snapshot,request,login}=await fixture(t);
  const a=connect('a'), b=connect('b'), old=connect('legacy');
  await until(()=>peer(a,'b') && peer(b,'a') && peer(old,'a') && peer(a,'legacy'));
  assert.equal(peer(a,'b').pairing,true);
  assert(!peer(a,'b').mutual && !peer(b,'a').mutual);
  assert.equal(peer(a,'legacy').maintenance,true);
  assert(!peer(a,'legacy').pairing && !peer(old,'a').pairing);
  assert.equal((await old.pairDevice({op:'generate'})).ok,false);
  for(const bad of [{op:'confirm'},{op:'generate',target:'b'},{op:'connect',code:'12345678',from:'a'}]){
    assert.equal((await a.pairDevice(bad)).code,'INVALID');
  }
  const code=(await a.pairDevice({op:'generate'})).value.code;
  assert(!JSON.stringify(a.snapshot()).includes(code));
  assert(!JSON.stringify(b.sessionPeers()).includes(code));
  assert.equal((await a.pairDevice({op:'cancel'})).ok,true);
  await joinGroup(a,b);
  await until(()=>peer(a,'b')?.mutual && peer(b,'a')?.mutual);
  const disk=snapshot();
  assert.equal(disk.extra,42);
  assert.equal(disk.sessionPairs.length,1);
  assert.deepEqual([...disk.sessionPairs[0]].sort(),[a.sessionPeers().registration,b.sessionPeers().registration].sort());
  await login();
  const overview=await request('overview');
  assert.deepEqual(overview.clients.find(c=>c.id==='a').paired,['b']);
  const restart=await fixture(t,disk);
  const again=restart.connect('a'), owner=restart.connect('b');
  await until(()=>peer(again,'b')?.mutual && peer(owner,'a')?.mutual);
  const status=await again.pairDevice({op:'status'});
  assert(status.value.members.some(m=>m.id==='b'));
  const result=await again.pairDevice({op:'unpair',target:'b',registration:owner.sessionPeers().registration});
  assert.equal(result.ok,true);
  await until(()=>peer(again,'b') && !peer(again,'b').mutual && !peer(owner,'a').mutual);
  assert.deepEqual(restart.snapshot().sessionPairs,[]);
});

test('removing a member ends outstanding mutual calls, leaves other edges intact and prevents same-id inheritance',async t=>{
  const {request,connect,snapshot,login}=await fixture(t);
  await login();
  await request('clients/add',{id:'other'});
  let release;
  const a=connect('a'), other=connect('other');
  const b=connect('b',()=>new Promise(resolve=>{release=resolve;}));
  await until(()=>peer(a,'b') && peer(other,'b') && peer(b,'a'));
  await joinGroup(a,b);
  await joinGroup(other,b);
  await until(()=>peer(a,'other')?.mutual && peer(a,'b')?.mutual);
  assert.equal(snapshot().sessionPairs.length,3);
  const pending=assert.rejects(a.requestSession({...peer(a,'b'),body:{op:'list'}}),{code:'SESSION_OFFLINE'});
  await until(()=>release);
  const generation=peer(a,'b').registration;
  await request(route,{id:'b'});
  await until(()=>peer(a,'b') && !peer(a,'b').mutual && !peer(b,'a').mutual && !peer(other,'b').mutual);
  await pending;
  release({ok:true,value:[]});
  assert.equal(peer(a,'other').mutual,true);
  assert.equal(snapshot().sessionPairs.length,1);
  assert.equal((await other.pairDevice({op:'status'})).value.connected,null);
  a.stop();
  await request('clients/remove',{id:'a'});
  assert.deepEqual(snapshot().sessionPairs,[]);
  await request('clients/add',{id:'a'});
  const fresh=connect('a');
  await until(()=>peer(fresh,'other'));
  assert(!peer(fresh,'other').mutual);
  assert.equal(peer(fresh,'b').registration,generation);
});
