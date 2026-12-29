import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installNativeChild} from '../client/native-child.js';

const tick = () => new Promise(resolve=>setImmediate(resolve));
function store(value) {
  const listeners = new Set();
  return {
    getSnapshot:()=>value,
    subscribe(fn) { listeners.add(fn);return ()=>listeners.delete(fn); },
    set(next) {value=next;for(const fn of listeners)fn();},
  };
}
const origin = 'https://test.invalid';
const identity = {target:'desk',instance:'host-1'};
const route = {...identity,workspaceId:'project',sessionId:'chosen',nonce:'one'};
function fixture(t,{hash='#dsh-relay-native=1',top=false}={}) {
  const responses=[],calls=[],opens=[],effects=[];
  const events=new Map();
  const parent={location:{origin},postMessage(data,to){assert.equal(to,origin);responses.push(data);}};
  let composer='previous',notify;
  const root={inert:false};
  const doc={
    documentElement:root,body:{},head:{append(){}},createElement:()=>({remove(){}}),
    querySelector(selector) {
      if (selector.includes('data-composer-session')) return {getAttribute:()=>composer};
      return null;
    },
  };
  const win={document:doc,parent,location:{origin,hash},setTimeout,clearTimeout,
    MutationObserver:class {
      constructor(fn){this.fn=fn}
      observe(){notify=this.fn}
      disconnect(){notify=undefined}
    },
    addEventListener(name,fn) {events.set(name,fn)},
    removeEventListener(name,fn) {if(events.get(name)===fn)events.delete(name)},
  };
  if(top)win.parent=win;
  globalThis.window=win;
  t.after(()=>{while(effects.length)effects.pop()();delete globalThis.window});
  const current=store({key:'previous'});
  const sessions=store({phase:'ready',byId:{chosen:{id:'chosen'},elsewhere:{id:'elsewhere'}}});
  const spaces=store({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen']}],archivedSessionIds:[]});
  const uiWorkspace={
    openSession(id) {opens.push(id);current.set({key:id});composer=id;},
    async openWorkspace(id,selected) {
      opens.push(id);selected('blank');current.set({key:'blank'});composer='blank';
    },
  };
  const ctx={sessions:{list:sessions},workspaces:{list:spaces},uiWorkspace,uiSession:{adapter:{current}},
    layout:{panelInfo:store({activePanelId:null})},
    inject(deps,fn){fn(ctx)},
    effect(fn){effects.push(fn())},
  };
  const device={self:identity.target,instance:identity.instance};
  const installed=installNativeChild(ctx,async req=>{calls.push(req);return {...device}});
  const send=(data,source=parent,from=origin)=>events.get('message')?.({
    source,origin:from,data:{type:'relay-native-open',...data},
  });
  return {responses,calls,opens,root,send,installed,sessions,spaces,current,device,uiWorkspace,
    click(){events.get('click')?.()},
    render(id){composer=id;notify?.([])}};
}

test('Standalone DSH and ordinary frames never start the native child handshake',async t=>{
  for(const opts of [{top:true},{hash:''}]){
    const f=fixture(t,opts);
    assert.equal(f.installed,false);
    assert.deepEqual(f.calls,[]);
    assert.equal(f.root.inert,false);
  }
});

test('Only the same-origin parent can open a session, once and only once',async t=>{
  const f=fixture(t);
  assert.equal(f.installed,true);
  assert.equal(f.root.inert,true);
  await tick();
  assert.deepEqual(f.responses,[{type:'relay-native-ready',...identity}]);
  f.send(route,{});
  f.send(route,undefined,'https://other.invalid');
  assert.deepEqual(f.opens,[]);
  f.send(route);
  f.send({...route,nonce:'duplicate'});
  await tick();
  assert.deepEqual(f.opens,['chosen']);
  assert.deepEqual(f.responses.slice(1),[{type:'relay-native-opened',...route}]);
  assert.equal(f.root.inert,false);
  f.current.set({key:'other'});
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.responses.at(-1).nonce,route.nonce);
});

test('Follow an intentional native branch only after its composer and workspace are confirmed',async t=>{
  const f=fixture(t);
  await tick();f.send(route);await tick();
  f.sessions.set({phase:'ready',byId:{chosen:{},branch:{title:'Follow-up'}}});
  f.spaces.set({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen','branch']}],archivedSessionIds:[]});
  f.click();
  f.current.set({key:'branch'});
  assert.equal(f.root.inert,true);
  f.render('branch');
  assert.equal(f.root.inert,false);
  const result=f.responses.at(-1);
  assert.equal(result.type,'relay-native-navigated');
  assert.equal(result.sessionId,'branch');
  assert.equal(result.previous,'chosen');
});

test('Wait for both the catalog and native composer before exposing the conversation',async t=>{
  const f=fixture(t);
  const snapshot=f.sessions.getSnapshot();
  f.sessions.set({...snapshot,phase:'pending'});
  f.uiWorkspace.openSession=id=>{f.opens.push(id);f.current.set({key:id})};
  await tick();f.send(route);await tick();
  assert.deepEqual(f.opens,[]);
  f.sessions.set(snapshot);await tick();
  assert.deepEqual(f.opens,['chosen']);
  assert.equal(f.root.inert,true);
  f.render('chosen');await tick();
  assert.equal(f.root.inert,false);
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
});

for (const [name,fields] of Object.entries({
  machine:{target:'another'},connection:{instance:'stale'},workspace:{workspaceId:'unknown'},
  membership:{sessionId:'elsewhere'},invalid:{sessionId:''},archived:{},
})) test('Reject a mismatched '+name+' before navigating',async t=>{
  const f=fixture(t);
  if(name==='archived')f.spaces.set({...f.spaces.getSnapshot(),archivedSessionIds:['chosen']});
  await tick();f.send({...route,...fields});await tick();
  assert.deepEqual(f.opens,[]);
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
  assert.equal(f.responses.at(-1).nonce,route.nonce);
});

test('Use the native blank without sending or resolving a different session while lists catch up',async t=>{
  const f=fixture(t);
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.deepEqual(f.opens,['project']);
  assert.equal(f.root.inert,true);
  f.sessions.set({phase:'ready',byId:{blank:{id:'blank',blank:true}}});
  f.spaces.set({...f.spaces.getSnapshot(),items:[{workspaceId:'project',sessionIds:['blank']}]});
  await tick();
  assert.equal(f.root.inert,false);
  assert.deepEqual(f.responses.at(-1),{type:'relay-native-opened',...route,sessionId:'blank'});
  assert.ok(f.calls.every(p=>p.op==='devices'));
});

test('Reject superseded new-session requests and do not reveal another conversation',async t=>{
  const f=fixture(t);
  f.uiWorkspace.openWorkspace=async()=>{};
  await tick();f.send({...route,sessionId:undefined});await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('A host identity change after ready cannot expose history',async t=>{
  const f=fixture(t);
  await tick();f.device.instance='replacement';f.send(route);await tick();
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('An unsolicited selection change never silently replaces an open conversation',async t=>{
  const f=fixture(t);
  await tick();f.send(route);await tick();
  f.spaces.set({phase:'ready',items:[{workspaceId:'project',sessionIds:['chosen','elsewhere']}],archivedSessionIds:[]});
  f.current.set({key:'elsewhere'});
  f.render('elsewhere');
  assert.equal(f.root.inert,true);
  assert.equal(f.responses.at(-1).type,'relay-native-error');
});

test('Startup restoration cannot replace an explicitly requested session before the first reveal',async t=>{
  const f=fixture(t);
  let displaced=true;
  f.uiWorkspace.openSession=id=>{
    f.opens.push(id);f.current.set({key:id});
    if(displaced){
      displaced=false;
      f.current.set({key:'previous'});
      f.render('previous');
    } else f.render(id);
  };
  await tick();f.send(route);await tick();
  assert.equal(f.root.inert,true);
  await new Promise(resolve=>setTimeout(resolve,880));
  assert.equal(f.responses.at(-1).type,'relay-native-opened');
  assert.deepEqual(f.opens,['chosen','chosen']);
  assert.equal(f.root.inert,false);
});
