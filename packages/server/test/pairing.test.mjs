import assert from 'node:assert/strict';
import test from 'node:test';
import { createPairing } from '../src/pairing.mjs';

function setup() {
  const registry=['a','b','c','d'].map(id=>({id,registration:id.repeat(32)}));
  let pairs=[], now=1e6, broken=false;
  const start=()=>createPairing({registry:()=>registry,pairs:()=>pairs,save:next=>{if(broken)throw Error();pairs=next;},online:()=>true,now:()=>now});
  let api=start();
  const op=(n,op,fields={})=>api.handle(registry[n],{op,...fields});
  return {op,registry,member:(i,j)=>api.paired(registry[i],registry[j]),tick:()=>now+=310000,
    fail:()=>broken=true,restart:()=>api=start(),drop:i=>api.disconnect(registry[i])};
}

test('join with a single-use device code, group mutuality, removal, stable membership across restart',()=>{
 const {op,member,registry,restart}=setup();
 const issue=()=>op(0,'generate').value.code;
 assert(!member(0,1));
 let code=issue();
 assert.match(code,/^\d{8}$/);
 assert(!op(0,'connect',{code}).ok);
 assert(!op(1,'connect',{code,target:'c'}).ok);
 assert.deepEqual(op(1,'connect',{code,target:'a'}),{ok:true,value:{connected:'a'}});
 assert(!op(2,'connect',{code}).ok);
 assert(member(1,0)&&member(0,1));
 assert.equal(op(0,'status').value.connected,'b');
 assert.equal(op(0,'status').value.issued,null);
 assert(op(2,'connect',{code:issue()}).ok);
 assert.deepEqual(op(1,'status').value.members.map(p=>p.id),['a','c']);
 restart();
 assert(member(1,2)&&member(2,1));
 assert(!member(0,3));
 assert(!op(3,'unpair',{target:'a',registration:registry[0].registration}).ok);
 assert(op(1,'unpair',{target:'a',registration:registry[0].registration}).ok);
 assert(!member(0,1)&&!member(0,2)&&member(1,2));
 assert(op(1,'unpair',{target:'b',registration:registry[1].registration}).ok);
 assert(!member(1,2));
});
test('codes expire, rotate, cancel and disappear on disconnect, rate limits survive reconnect',()=>{
 const {op,tick,drop}=setup();
 const issue=()=>op(0,'generate').value.code;
 const stale=issue();tick();assert(!op(1,'connect',{code:stale}).ok);
 const old=issue();const newer=issue();assert(!op(1,'connect',{code:old}).ok);
 op(0,'cancel');assert(!op(1,'connect',{code:newer}).ok);
 const lost=issue();drop(0);assert(!op(1,'connect',{code:lost}).ok);
 for(let i=0;i<6;i++)op(1,'connect',{code:'11112222'});
 drop(1);
 assert.equal(op(1,'connect',{code:issue()}).code,'BUSY');
 tick();
 assert(op(1,'connect',{code:issue()}).ok);
});
test('do not join two existing groups or expose uncommitted pairs',()=>{
 const {op,fail,member}=setup();
 const join=(i,j)=>op(j,'connect',{code:op(i,'generate').value.code});
 assert(join(0,1).ok && join(2,3).ok);
 assert(!join(0,3).ok && !member(0,3));
 fail();
 assert(!op(1,'unpair',{target:'a',registration:'a'.repeat(32)}).ok);
 assert(member(0,1));
});
