import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createSessionAccess} from '../src/session-access.mjs';
import {createPreferences} from '../src/permissions.mjs';
function setup(t) {
 const dir=mkdtempSync(join(tmpdir(),'relay-perms-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'rules.json');
 const peer={id:'viewer',instance:'v1',registration:'b'.repeat(32),maintenance:true,mutual:true,version:'1.0.0'};
 const roster={self:'home',instance:'h1',registration:'a'.repeat(32),peers:[peer]};
 const host={available:()=>true,workspaces:async()=>[{id:'w',name:'Private name'},{id:'else'}]};
 const service={sessionPeers:()=>roster,peers:()=>({peers:[{id:'viewer'}]})};
 let updates=0;
 const open=()=>createSessionAccess({service,host:()=>host,preferences:createPreferences(file,()=> 'https://relay.invalid'),updater:{run:async()=>{updates++;return {state:'applied'}}}});
 const receive=(app,op,extra={})=>app.receive({from:'viewer',instance:peer.instance,body:{op,...extra}});
 const owner=(app,op,extra={})=>app.call({op,target:'viewer',instance:peer.instance,...extra});
 return {file,open,owner,receive,roster,peer,updates:()=>updates};
}
test('only a fixed update signal is accepted, approval on the target is the default',async t=>{
 const {open,owner,updates,receive}=setup(t);const a=open();
 assert.equal((await receive(a,'updateNotice',{version:'external'})).ok,false);
 assert.equal((await receive(a,'updateNotice')).ok,true);
 const inbox=await a.call({op:'inbox'});
 assert.equal(inbox.auto,false);
 assert.equal(updates(),0);
 await owner(a,'acceptUpdate',{noticeId:inbox.items[0].id,confirm:true});
 assert.equal(updates(),1);
 await assert.rejects(owner(a,'acceptUpdate',{noticeId:inbox.items[0].id,confirm:true}));
 assert.equal(updates(),1);
});
test('automatic requires local consent and only accepts admitted peers',async t=>{
 const {file,open,owner,receive,peer,updates}=setup(t);
 const a=open();
 await a.call({op:'autoUpdate',enabled:true,confirm:true});
 const b=open();
 assert.equal((await b.call({op:'inbox'})).auto,true);
 peer.mutual=false;
 assert.equal((await receive(b,'updateNotice')).ok,false);
 await b.tick();
 assert.equal(updates(),0);
 peer.mutual=true;
 await receive(b,'updateNotice');
 await b.tick();
 assert.equal(updates(),1);
 peer.registration='9'.repeat(32);peer.instance='changed';peer.mutual=false;
 await receive(b,'updateNotice');
 await b.tick();
 assert.equal(updates(),1);
 assert.equal(statSync(file).mode&0o777,0o600);
 assert.doesNotMatch(readFileSync(file,'utf8'),/Private name|viewer/);
});
test('accepted busy updates run once on the next idle tick',async t=>{
 const {file,peer,roster,owner,receive}=setup(t);
 let tries=0;
 const app=createSessionAccess({service:{sessionPeers:()=>roster},host:()=>null,
   preferences:createPreferences(file,()=> 'https://relay.invalid'),updater:{run:async()=>({state:++tries===1?'busy':'applied'})}});
 await receive(app,'updateNotice');
 const {id}= (await app.call({op:'inbox'})).items[0];
 await owner(app,'acceptUpdate',{noticeId:id,confirm:true});
 assert.equal((await app.call({op:'inbox'})).items[0].accepted,true);
 await app.tick();await app.tick();
 assert.equal(tries,2);
 assert.deepEqual((await app.call({op:'inbox'})).result,{state:'applied',from:peer.id});
});

test('admission replaces the permission RPC, including on reconnect',async t=>{
 const {open,owner,receive,peer,roster}=setup(t);
 let app=open();
 for(const op of ['grant','forget','accessRequest','revoke']){
   await assert.rejects(owner(app,op,{confirm:true,workspaceId:'w',remember:true}));
   assert.equal((await receive(app,op)).ok,false);
 }
 assert.equal((await receive(app,'catalog')).value.all,true);
 app.clear();peer.instance='v2';roster.instance='h2';app=open();
 assert.equal((await receive(app,'catalog')).value.workspaces.length,2);
 peer.mutual=false;
 assert.equal((await receive(app,'catalog')).code,'DENIED');
});
test('the local exception survives reboots, blocks only inbound traffic and remains reversible', async t=>{
 const {open,receive,peer,roster}=setup(t);
 let a=open();
 const change=enabled=>a.call({op:'control',target:peer.id,registration:peer.registration,enabled,confirm:true});
 assert.equal((await receive(a,'catalog')).ok,true);
 await change(false);
 assert.equal((await receive(a,'catalog')).code,'DENIED');
 assert.equal((await receive(a,'updateNotice')).code,'DENIED');
 a.clear();peer.instance='after';roster.instance='new';a=open();
 assert.equal((await receive(a,'catalog')).code,'DENIED');
 const d=(await a.call({op:'devices'})).peers.find(p=>p.id===peer.id);
 assert.equal(d.mutual,true);
 assert.equal(d.allowControl,false);
 await change(true);
 assert.equal((await receive(a,'catalog')).ok,true);
});
