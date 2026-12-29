import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {createServer} from 'node:http';
import WebSocket,{WebSocketServer} from 'ws';
import {createNativeTarget} from '../src/native-target.mjs';

const host='127.0.0.1';
const alice={from:'alice',instance:'1'.repeat(32),toInstance:'3'.repeat(32)};
const bob={...alice,from:'bob',instance:'2'.repeat(32)};
const request=Buffer.from('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n');
class Channel extends EventEmitter {
  readyState=1;
  bufferedAmount=0;
  send(data,cb){this.emit('response',Buffer.from(data));cb?.()}
  close(){if(this.readyState===1){this.readyState=3;this.emit('close')}}
  terminate(){this.close()}
  pause(){}
  resume(){}
  async exchange(data=request) {
    const next=once(this,'response');
    this.emit('message',data,true);
    const [chunk]=await next;
    return chunk.toString();
  }
}

async function fixture(t) {
  let provider;
  const created=[];
  const blocked=new Set();
  const roster={self:'local',instance:alice.toInstance,registration:'a'.repeat(32),
    peers:[alice,bob].map(i=>({id:i.from,instance:i.instance,registration:i.instance,native:true,mutual:true}))};
  const ctx={connection:{
    authentication:{register(p){provider=p;return ()=>{provider=null}}},
    createPeer(options){
      assert.deepEqual(options,{principal:{kind:'owner'}});
      const controller=new AbortController();
      const peer={...options,signal:controller.signal,id:'peer-'+created.length,dispose(){controller.abort()}};
      created.push(peer);return peer;
    },
  }};
  const server=createServer((req,res)=>{
    const peer=provider.authenticate(req);
    if(peer && req.url==='/asset') {
      const asset=Buffer.alloc(5*1024*1024,65);
      res.writeHead(200,{'content-length':asset.length,connection:'close'});
      return res.end(asset);
    }
    res.writeHead(peer?200:401,{'content-length':String(peer?.id.length || 0)});
    res.end(peer?.id);
  });
  server.on('upgrade',(req,socket)=>{
    const peer=provider.authenticate(req);
    socket.on('error',()=>{});
    if(!peer)return socket.destroy();
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: test\r\n\r\n');
    socket.on('data',b=>socket.write(b));
  });
  server.listen(0,host);await once(server,'listening');
  const opts={roster:()=>roster,preferences:{permits:(_,p)=>!blocked.has(p.id)},host,port:server.address().port};
  const target=createNativeTarget(ctx,opts);
  t.after(async()=>{await target.close();server.closeAllConnections();server.close()});
  const open=(identity=alice)=>{
    const ws=new Channel();
    assert.equal(target.accept(ws,identity),true);
    return ws;
  };
  return {open,opts,ctx,target,roster,blocked,created,auth:()=>provider};
}

test('Only DSH with its public authentication provider and a fixed local listener is eligible',()=>{
  const opts={roster:()=>null,preferences:{permits:()=>false},host,port:3080};
  const ctx={connection:{authentication:{register:()=>()=>{}},createPeer(){}}};
  assert.throws(()=>createNativeTarget({},opts));
  assert.throws(()=>createNativeTarget(ctx,{...opts,port:0}));
  assert.throws(()=>createNativeTarget(ctx,{...opts,host:'192.0.2.255'}));
  assert.throws(()=>createNativeTarget({...ctx,webServer:{protocol:'https:'}},opts));
});

test('The live socket pair authenticates HTTP, shares one device Peer, and never blesses an unrelated socket',async t=>{
  const f=await fixture(t);
  const first=f.open();
  assert.match(await first.exchange(),/peer-0$/);
  assert.match(await f.open().exchange(),/peer-0$/);
  assert.match(await f.open(bob).exchange(),/peer-1$/);
  assert.equal(f.created.length,2);
  assert.equal(f.target.owns(f.created[0]),true);
  assert.equal(f.target.owns({id:f.created[0].id}),false);
  assert.equal(f.auth().authenticate({headers:{host}}),undefined);
  const unrelated=await fetch('http://'+host+':'+f.opts.port);
  assert.equal(unrelated.status,401);
  first.close();
  assert.match(await f.open().exchange(),/peer-0$/);
  await f.target.close();
  assert.equal(f.auth(),null);
  assert.ok(f.created.every(p=>p.signal.aborted));
});

test('A real binary transport returns a complete large asset in bounded frames',async t=>{
  const f=await fixture(t);
  const server=new WebSocketServer({host,port:0});
  t.after(()=>server.close());
  await once(server,'listening');
  server.once('connection',ws=>f.target.accept(ws,alice));
  const client=new WebSocket('ws://'+host+':'+server.address().port,{maxPayload:4*1024*1024});
  t.after(()=>client.terminate());
  const frames=[];
  client.on('message',(bytes,binary)=>frames.push({bytes,binary}));
  await once(client,'open');
  const done=once(client,'close');
  client.send(Buffer.from('GET /asset HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n'));
  await done;
  assert.ok(frames.length>1 && frames.every(f=>f.binary && f.bytes.length<=128*1024));
  const response=Buffer.concat(frames.map(f=>f.bytes));
  const body=response.subarray(response.indexOf('\r\n\r\n')+4);
  assert.equal(body.length,5*1024*1024);
  assert.ok(body.equals(Buffer.alloc(body.length,65)));
});

test('Disallow an obsolete generation, a disconnected source or a device without explicit native capability',async t=>{
  const f=await fixture(t);
  for(const changes of [{from:'none'},{toInstance:'offline'},{instance:'former'}]){
    assert.equal(f.target.accept(new Channel(),{...alice,...changes}),false);
  }
  const peer=f.roster.peers[0];
  for(const change of [{native:false},{mutual:false}]){
    f.roster.peers[0]={...peer,...change};
    assert.equal(f.target.accept(new Channel(),alice),false);
  }
  f.roster.peers[0]=peer;
  f.blocked.add(alice.from);
  assert.equal(f.target.accept(new Channel(),alice),false);
  assert.equal(f.created.length,0);
});

test('Revocation closes the upgraded stream and all sibling HTTP channels for only that device',async t=>{
  const f=await fixture(t);
  const stream=f.open(),page=f.open(),other=f.open(bob);
  assert.match(await stream.exchange(Buffer.from('GET /api/remote.mux HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: upgrade\r\nUpgrade: test\r\n\r\n')),/101 Switching/);
  assert.equal(await stream.exchange(Buffer.from('live')),'live');
  assert.match(await page.exchange(),/peer-0$/);
  f.blocked.add(alice.from);
  f.target.recheck();
  assert.equal(stream.readyState,3);
  assert.equal(page.readyState,3);
  assert.equal(f.created[0].signal.aborted,true);
  assert.equal(other.readyState,1);
  assert.match(await other.exchange(),/peer-1$/);
});

test('Every admission revalidates the current roster, even on HTTP keep-alive',async t=>{
  const f=await fixture(t);
  const page=f.open();
  assert.match(await page.exchange(),/peer-0$/);
  f.roster.peers[0].mutual=false;
  const closed=once(page,'close');
  page.emit('message',request,true);
  await closed;
  assert.ok(f.created[0].signal.aborted);
});

test('Non-binary frames are refused and a changed registration retires the old Peer',async t=>{
  const f=await fixture(t);
  const a=f.open();
  a.emit('message',Buffer.from('unexpected'),false);
  assert.equal(a.readyState,3);
  const b=f.open();
  assert.match(await b.exchange(),/peer-0$/);
  f.roster.peers[0].registration='5'.repeat(32);
  f.target.recheck();
  assert.equal(b.readyState,3);
  assert.equal(f.created[0].signal.aborted,true);
});
