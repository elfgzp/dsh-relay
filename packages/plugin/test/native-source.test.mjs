import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeBrowser, nativeHeaders, nativeRoute, installNativeRoutes} from '../src/native-source.mjs';

const peer={id:'east',instance:'a'.repeat(32),mutual:true,native:true};
const roster={instance:'b'.repeat(32),peers:[peer]};
const base='/dsh-native/'+peer.instance+'/';
test('Only a live paired generation with matching capability can own a native view',()=>{
  assert.equal(nativeRoute(roster,base+'api/remote.mux').path,'/api/remote.mux');
  assert.equal(nativeRoute(roster,base+'plugins/test.js?v=4').path,'/plugins/test.js?v=4');
  for(const change of [{instance:roster.instance},{mutual:false},{native:false}]){
    assert.equal(nativeRoute({...roster,peers:[{...peer,...change}]},base),null);
  }
  for(const path of ['../api','%2e%2e/api','/api','dsh-native/x','dsh-relay/relay.status','_/?pick=west','__relay/status']){
    assert.equal(nativeRoute(roster,base+path),null,path);
  }
});
test('Keep request content and websocket negotiation separate from the controlling page identity',()=>{
  const headers=nativeHeaders({cookie:'private',authorization:'private','content-type':'application/json','x-client':'other','sec-websocket-key':'key'},false);
  assert.deepEqual(headers,{host:'127.0.0.1','content-type':'application/json'});
  assert.equal(nativeHeaders({'sec-websocket-key':'key'},true)['sec-websocket-key'],'key');
});
test('No anonymous, secondary or nested access and removal of obsolete upgrade paths',async()=>{
  const routes=new Map();let now=roster;
  const register=r=>{routes.set(r.path,r);return ()=>routes.delete(r.path)};
  const n=installNativeRoutes({register,registerUpgrade:register},{roster:()=>now,open:()=>assert.fail('must not open'),owns:p=>p.internal});
  n.recheck(); assert.ok(routes.has(base+'api/remote.mux'));
  const r=routes.get('/dsh-native');
  assert.equal(r.auth,'required');
  for(const p of [undefined,{principal:{kind:'device'}},{principal:{kind:'owner'},internal:true},{principal:{kind:'owner'},signal:{aborted:true}}]){
    let status;
    await r.handler({url:base,headers:{},method:'GET'}, {writeHead(code){status=code;return this},end(){}},p);
    assert.equal(status,403);
  }
  now=null;n.recheck();assert.equal(routes.size,1);
  n.close();assert.equal(routes.size,0);
});

test('Nested DSH plugins resolve root-relative requests only on their own mount',async()=>{
  const origin='https://desk.test';
  class Xhr { open(...args){return args} }
  const win={fetch:async x=>x,location:new URL(origin+base),XMLHttpRequest:Xhr,Request};
  nativeBrowser(win);
  assert.equal(await win.fetch('/api/a?q=1'),origin+base+'api/a?q=1');
  assert.equal(await win.fetch('https://external.test/path'),'https://external.test/path');
  assert.equal(await win.fetch(base+'api/b'),base+'api/b');
  const r=await win.fetch(new Request(origin+'/plugin/run',{method:'POST',body:'abc'}));
  assert.equal(r.url,origin+base+'plugin/run');
  assert.equal(r.method,'POST');
  assert.equal(await r.text(),'abc');
  assert.deepEqual(new Xhr().open('GET',new URL('/list',origin),true),['GET',origin+base+'list',true]);
  const top={fetch:x=>x,location:new URL(origin+'/')};
  nativeBrowser(top);
  assert.equal(top.fetch('/api'),'/api');
});
