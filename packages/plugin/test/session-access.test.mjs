import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSessionAccess } from '../src/session-access.mjs';

function fixture() {
  const ids = ['laptop', 'cloud', 'tower'];
  const links = new Map(ids.map(id => [id, randomUUID()]));
  const calls = [];
  const admitted = new Set(["laptop"]);
  const nodes = {}, hosts = {};
  let delay;
  for (const id of ids) {
    const host = {
      available: () => true,
      workspaces: async () => [{id:'allowed', name:id}, {id:'other', name:'Hidden'}],
      list: async () => [{id:'one',title:id,workspaceId:'allowed'}, {id:'two',workspaceId:'other'}],
      read: async ({sessionId,workspaceId}) => {
        calls.push([id, 'read', sessionId]);
        await delay;
        return {id:sessionId,workspaceId:sessionId==='one'?'allowed':'other',busy:false,messages:[{role:'assistant',text:id}]};
      },
      create: async ({workspaceId}) => { calls.push([id,'create']); await delay; return {id:'one',workspaceId,title:'title'}; },
      send: async ({sessionId,text}) => {calls.push([id,'send',sessionId,text]);return {ok:true};},
      cancel: async ({sessionId}) => {calls.push([id,'cancel',sessionId]);return {ok:true};},
    };
    const service = {
      peers: () => ({self:id,peers:ids.map(i=>({id:i,online:true,hostname:i}))}),
      sessionPeers: () => ({self:id,instance:links.get(id),peers:ids.filter(i=>i!==id).map(i=>({id:i,instance:links.get(i),mutual:admitted.has(i)&&admitted.has(id)}))}),
      requestSession: async ({id:to,instance,body}) => {
        assert.equal(instance,links.get(to));
        return nodes[to].receive({from:id,instance:links.get(id),body});
      },
    };
    hosts[id]=host;
    nodes[id] = createSessionAccess({service,host:()=>host});
  }
  const target = (id) => ({target:id,instance:links.get(id)});
  const grant = id => admitted.add(id);
  const remove = id => admitted.delete(id);
  return {nodes,hosts,links,calls,grant,remove,target,hold:()=>{let next;delay=new Promise(r=>{next=r;});return next;}};
}
const base={workspaceId:'allowed'};
const denied=e=>e.code==='DENIED';

test('only admitted computers can directly access all registered workspaces',async()=>{
  const {nodes,grant,calls,target}=fixture();
  const query={...target('cloud'),op:'catalog'};
  await assert.rejects(nodes.laptop.call(query),denied);
  await assert.rejects(nodes.cloud.call({...target('laptop'),op:'grant',workspaceId:'allowed'}));
  await assert.rejects(nodes.cloud.call({...target('laptop'),op:'grant',confirm:true,workspaceId:'absent'}));
  await grant('cloud');
  assert.deepEqual((await nodes.laptop.call(query)).workspaces.map(w=>w.id),['allowed','other']);
  assert.deepEqual((await nodes.laptop.call({...query,...base,op:'list'})).map(s=>s.id),['one']);
  await assert.rejects(nodes.tower.call(query),denied);
  assert.equal((await nodes.cloud.call({...target('laptop'),op:'catalog'})).all,true);
  await assert.rejects(nodes.laptop.call({...query,op:'list',workspaceId:'absent'}),denied);
  await assert.rejects(nodes.laptop.call({...query,op:'send',workspaceId:'absent',sessionId:'two',requestId:randomUUID(),text:'no'}),denied);
  assert.equal(calls.length,0);
  const d=await nodes.cloud.call({op:'devices'});
  assert.equal(d.peers.find(p=>p.id==='laptop').mutual,true);
  assert.equal(d.peers.filter(p=>p.local).length,1);
});

test('same session id on three owners, independent sends and cancellation, no cross-delivery', async()=>{
  const {nodes,grant,calls,target}=fixture();
  await grant('cloud'); await grant('tower');
  for (const id of ['laptop','tower','cloud']) {
    const p={...target(id),...base,sessionId:'one'};
    assert.equal((await nodes.laptop.call({...p,op:'read'})).messages[0].text,id);
    await nodes.laptop.call({...p,op:'send',text:id,requestId:randomUUID()});
    await nodes.laptop.call({...p,op:'cancel',requestId:randomUUID()});
  }
  assert.deepEqual(calls.filter(c=>c[1]==='send').map(c=>[c[0],c[3]]),[['laptop','laptop'],['tower','tower'],['cloud','cloud']]);
  assert.equal(calls.filter(c=>c[1]==='cancel').length,3);
});

test('simultaneous and repeated first prompts run once, request id cannot change payload',async()=>{
  const {nodes,grant,calls,target}=fixture(); await grant('cloud');
  const p={...target('cloud'),...base,op:'create',text:'one',requestId:randomUUID()};
  const run=()=>nodes.laptop.call(p);
  const [a,b]=await Promise.all([run(),run()]);
  assert.deepEqual(a,b); assert.deepEqual(await run(),a);
  assert.deepEqual(calls,[['cloud','create'],['cloud','send','one','one']]);
  await assert.rejects(nodes.laptop.call({...p,text:'two'}));
  await assert.rejects(nodes.laptop.call({...p,text:'x'.repeat(13000),requestId:randomUUID()}));
  assert.equal(calls.length,2);
});

test('revoking a grant while creating prevents dispatch of the first prompt',async()=>{
  const {nodes,grant,remove,target,calls,hold}=fixture(); await grant('cloud');
  const release=hold();
  const pending=nodes.laptop.call({...target('cloud'),...base,op:'create',text:'one',requestId:randomUUID()});
  await new Promise(r=>setImmediate(r));
  assert.equal(calls[0][1],'create');
  remove('cloud');
  release();
  await assert.rejects(pending,denied);
  assert.equal(calls.length,1);
});

test('revocation drops an in-flight result and neither side can reuse a stale connection grant',async()=>{
  const {nodes,links,grant,remove,target,hold}=fixture(); await grant('cloud');
  const p={...target('cloud'),...base,op:'read',sessionId:'one'};
  const release=hold();
  const pending=nodes.laptop.call(p);
  await new Promise(r=>setImmediate(r));
  remove('cloud');
  release(); await assert.rejects(pending,denied);
  await grant('cloud'); links.set('laptop',randomUUID());
  assert.equal((await nodes.laptop.call(p)).id,'one');
  await grant('cloud'); links.set('cloud',randomUUID());
  await assert.rejects(nodes.laptop.call(p),e=>e.code==='OFFLINE');
  assert.equal((await nodes.laptop.call({...p,...target('cloud')})).id,'one');
});

test('the local owner pages registered workspaces together by recency then id',async()=>{
  const {nodes,hosts,target}=fixture();
  const request={...target('laptop'),op:'localList'};
  const rows=Array.from({length:201},(_,i)=>({
    id:'thread-'+String(i).padStart(3,'0'),workspaceId:i%2?'allowed':'other',updatedAt:10,
  }));
  rows.unshift({id:'z-newest',workspaceId:'other',updatedAt:20});
  hosts.laptop.list=async args=>{
    assert.deepEqual(args,{});
    return [{id:'removed',workspaceId:'deleted',updatedAt:100},...rows.slice().reverse()];
  };
  const first=await nodes.laptop.call(request);
  assert.deepEqual(first,{items:rows.slice(0,200),next:rows[199].id});
  const last=await nodes.laptop.call({...request,after:first.next});
  assert.deepEqual(last,{items:rows.slice(200),next:null});
  await assert.rejects(nodes.laptop.call({...request,after:'removed'}),{code:'SESSION_NOT_FOUND'});
  await assert.rejects(nodes.laptop.call({...request,after:123}),{code:'INVALID'});
});

test('localList requires the current local instance and is never a peer command',async()=>{
  const {nodes,hosts,links,target,grant}=fixture();
  await grant('cloud');
  const body={...target('cloud'),op:'localList',workspaceId:'allowed'};
  let queries=0;
  hosts.cloud.list=async()=>{ queries++; links.set('cloud',randomUUID()); return []; };
  await assert.rejects(nodes.cloud.call({...body,instance:'stale'}),{code:'OFFLINE'});
  await assert.rejects(nodes.laptop.call(body),{code:'INVALID'});
  const reply=await nodes.cloud.receive({from:'laptop',instance:links.get('laptop'),body});
  assert.deepEqual(reply,{ok:false,code:'INVALID'});
  assert.equal(queries,0);
  await assert.rejects(nodes.cloud.call(body),denied);
  assert.equal(queries,1);
});

test('a large authorized workspace is paged without returning unrelated rows',async()=>{
  const {hosts,nodes,grant,target}=fixture();await grant('cloud');
  const records=Array.from({length:2300},(_,i)=>({id:'thread-'+i,title:'会话'.repeat(80),workspaceId:'allowed'}));
  hosts.cloud.list=async()=>[...records,{id:'private',workspaceId:'other'}];
  const received=[];let after;
  do {
    const page=await nodes.laptop.call({...target('cloud'),...base,op:'list',page:true,after});
    assert(Buffer.byteLength(JSON.stringify(page))<250*1024);
    assert(page.items.length && page.items.length<=200);
    received.push(...page.items);
    after=page.next;
  } while (after);
  assert.deepEqual(received,records);
});

test('an unsubmitted write can retry but an ambiguous dispatch is never retried',async()=>{
  const {hosts,nodes,grant,target}=fixture();await grant('cloud');
  const p={...target('cloud'),...base,op:'send',sessionId:'one',requestId:randomUUID(),text:'one'};
  let attempts=0;
  hosts.cloud.send=async req=>{
    if (++attempts===1) throw Object.assign(new Error(),{code:'HOST_UNAVAILABLE'});
    req.onDispatch();
    throw Object.assign(new Error(),{code:'HOST_TIMEOUT'});
  };
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_UNAVAILABLE'});
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_TIMEOUT'});
  await assert.rejects(nodes.laptop.call(p),{code:'HOST_TIMEOUT'});
  assert.equal(attempts,2);
});

test('transport cannot administer remote grants or supply its own sender',async()=>{
  const {nodes,target}=fixture();
  for (const op of ['grant','devices','revoke','anything']) {
    const r=await nodes.cloud.receive({from:'laptop',instance:target('laptop').instance,body:{op,confirm:true,...base}});
    assert.equal(r.ok,false);
  }
  await assert.rejects(nodes.laptop.call({...target('cloud'),op:'catalog'}),denied);
});

test('all-workspace paging uses a single listing, ignores deleted workspaces and requires current membership',async()=>{
  const {hosts,nodes,grant,remove,target}=fixture();
  const request={...target('cloud'),op:'list',all:true,page:true};
  let lists=0;
  hosts.cloud.list=async args=>{
    assert.deepEqual(args,{});
    lists++;
    return Array.from({length:204},(_,i)=>({id:'s'+i,workspaceId:i===203?'missing':i%2?'allowed':'other',updatedAt:i}));
  };
  await assert.rejects(nodes.laptop.call(request),denied);
  assert.equal(lists,0);
  grant('cloud');
  const head=await nodes.laptop.call(request);
  assert.equal(head.items.length,200);
  assert.equal(head.items[0].id,'s202');
  assert.equal(lists,1);
  const tail=await nodes.laptop.call({...request,after:head.next});
  assert.deepEqual(tail.items.map(r=>r.id),['s2','s1','s0']);
  remove('cloud');
  await assert.rejects(nodes.laptop.call(request),denied);
  assert.equal(lists,2);
  assert.equal((await nodes.cloud.receive({from:'laptop',instance:target('laptop').instance,body:{op:'catalog',mutual:true}})).ok,false);
});
