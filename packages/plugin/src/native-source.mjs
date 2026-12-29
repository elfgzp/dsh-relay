// A named, authenticated DSH submount per live target generation. The relay
// picks the other end before the first HTTP byte. Neither host's cookies
// nor the browser's global relay selection are used to choose the target.
import { Agent, request } from 'node:http';
import { createWebSocketStream } from 'ws';

const root='/dsh-native';
const generation = /^[a-f0-9]{32}$/;
const eligible=p=>p?.native===true && p.mutual===true && generation.test(p.instance);
const mux='/api/remote.mux';
export function nativeRoute(roster,url) {
  const m=/^\/dsh-native\/([a-f0-9]{32})(\/[^?#]*)(\?[^#]*)?$/.exec(url);
  if (!m || !roster) return null;
  const peer=roster.peers.find(p=>eligible(p) && p.instance===m[1]);
  if (!peer) return null;
  let path;
  try { path=decodeURIComponent(m[2]); } catch { return null; }
  if (path.includes('//') || /[\\\x00-\x1f%]/.test(path) || path.split('/').some(s=>s==='.'||s==='..')
    || /^\/(?:__relay|_|dsh-native|dsh-relay)(\/|$)/i.test(path) && path!=='/dsh-relay/relay.session') return null;
  return {peer,path:m[2]+(m[3]||'')};
}

export function nativeHeaders(original,upgrade) {
  const headers={host:'127.0.0.1'};
  const allowed=['accept','accept-language','content-type','content-length','range','if-range','user-agent'];
  if (upgrade) {
    headers.upgrade='websocket';
    headers.connection='Upgrade';
    allowed.push('sec-websocket-key','sec-websocket-version','sec-websocket-protocol','sec-websocket-extensions');
  }
  for(const field of allowed)if(original[field]!==undefined)headers[field]=original[field];
  return headers;
}

function responseHeaders(original) {
  const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
  for(const name of ['content-type','content-encoding','content-disposition','content-range','accept-ranges','content-length','content-security-policy','x-frame-options']) {
    if(original[name]!==undefined)headers[name]=original[name];
  }
  return headers;
}

// One TLS-authenticated binary pipe per HTTP connection. Keep alive for
// module and RPC traffic. WebSocket upgrades keep their own dedicated pipe.
function tunnelAgent(open,peer) {
  const agent=new Agent({keepAlive:true,maxSockets:8,maxFreeSockets:3,timeout:30000});
  const live=new Set();
  let closed=false;
  agent.createConnection=(_,done)=>{
    if(closed) { queueMicrotask(()=>done(new Error('offline')));return; }
    let ws,settled=false;
    const fail=()=>{
      if(settled)return;
      settled=true;
      ws?.terminate();
      done(new Error('Native DSH connection unavailable'));
    };
    try { ws=open(peer); } catch { queueMicrotask(fail);return; }
    live.add(ws);
    const timer=setTimeout(fail,12000);
    timer.unref?.();
    ws.on('error',fail);
    ws.once('close',()=>{live.delete(ws);clearTimeout(timer);fail();});
    ws.once('message',(raw,binary)=>{
      if(settled)return;
      if(closed || binary || raw.length>100 || !/^\{\s*"ready"\s*:\s*1\s*\}$/.test(String(raw)))return fail();
      clearTimeout(timer);
      settled=true;
      const stream=createWebSocketStream(ws,{allowHalfOpen:false});
      stream.ref=stream.unref=stream.setNoDelay=stream.setKeepAlive=()=>stream;
      let timeout;
      stream.setTimeout=(ms,cb)=>{
        clearTimeout(timeout);
        if(cb) stream.once('timeout',cb);
        if(ms>0) {
          timeout=setTimeout(()=>stream.emit('timeout'),ms);
          timeout.unref?.();
        }
        return stream;
      };
      stream.once('close',()=>clearTimeout(timeout));
      // The HTTP client owns normal errors. An upgraded stream can lose its
      // owner in the gap between an upgrade and the downstream close.
      stream.on('error',()=>{});
      done(null,stream);
    });
  };
  return {agent,dispose(){closed=true;agent.destroy();for(const ws of live)ws.terminate();}};
}

export function installNativeRoutes(web,{roster,open,owns}) {
  const routes=new Map();
  const authorized=(req,peer)=>peer?.principal?.kind==='owner' && !peer.signal?.aborted &&
    !owns(peer) && !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
  const respond=(res,code)=>res.writeHead(code,{'cache-control':'no-store'}).end();
  function prepare(req,peer,upgrade) {
    if (!authorized(req,peer))return;
    const route=nativeRoute(roster(),req.url);
    if (!route || !['GET','POST','HEAD','PUT','DELETE','PATCH','OPTIONS'].includes(req.method))return;
    const mounted=routes.get(route.peer.instance);
    if (!mounted || mounted.id!==route.peer.id || (upgrade && route.path.split('?')[0]!==mux))return;
    return {host:'127.0.0.1',port:80,agent:mounted.agent,path:route.path==='/'?'/index.html':route.path,method:req.method,
      headers:nativeHeaders(req.headers,upgrade)};
  }
  function handle(req,res,peer) {
    const opts=prepare(req,peer,false);
    if(!opts)return respond(res,403);
    const upstream=request(opts,reply=>{
      const status=reply.statusCode||502;
      if(status>=300 && status<400){reply.resume();respond(res,502);return;}
      res.writeHead(status,responseHeaders(reply.headers));
      reply.on('error',()=>res.destroy());
      res.once('close',()=>reply.destroy());
      reply.pipe(res);
    });
    upstream.on('error',()=>{if(res.headersSent)res.destroy();else if(!res.destroyed)respond(res,502);});
    res.once('close',()=>{if(!res.writableEnded)upstream.destroy()});
    req.on('error',()=>upstream.destroy());
    req.pipe(upstream);
  }
  function upgrade(req,socket,head,peer) {
    const opts=prepare(req,peer,true);
    if (!opts || req.headers.upgrade?.toLowerCase()!=='websocket') {socket.destroy();return;}
    const upstream=request(opts);
    const stop=()=>{socket.destroy();upstream.destroy();};
    socket.once('close',stop);
    socket.on('error',stop);
    upstream.on('error',stop);
    upstream.once('response',res=>{res.destroy();stop();});
    upstream.once('upgrade',(res,other,first)=>{
      if(socket.destroyed || res.statusCode!==101 || !res.headers['sec-websocket-accept']){other.destroy();return stop();}
      const fields=['HTTP/1.1 101 Switching Protocols','Connection: Upgrade','Upgrade: websocket'];
      for(const k of ['sec-websocket-accept','sec-websocket-protocol','sec-websocket-extensions']){
        if(res.headers[k])fields.push(k+': '+res.headers[k]);
      }
      socket.write(fields.join('\r\n')+'\r\n\r\n');
      if(first.length)socket.write(first);
      if(head.length)other.write(head);
      other.once('error',stop);other.once('close',stop);
      socket.once('close',()=>other.destroy());
      socket.pipe(other).pipe(socket);
    });
    upstream.end();
  }
  const off=web.register({kind:'prefix',path:root,auth:'required',handler:handle});
  function recheck(){
    const r=roster();
    for(const [key,item] of routes) {
      if(item.source===r?.instance && r.peers.some(p=>eligible(p) && p.id===item.id && p.instance===key))continue;
      routes.delete(key);item.unregister();item.dispose();
    }
    for(const p of r?.peers||[]){
      if(!eligible(p) || routes.has(p.instance))continue;
      const unregister=web.registerUpgrade({path:root+'/'+p.instance+mux,auth:'required',handler:upgrade});
      routes.set(p.instance,{...tunnelAgent(open,p),id:p.id,source:r.instance,unregister});
    }
  }
  return {recheck,close(){
    off();for(const item of routes.values()){item.unregister();item.dispose();}routes.clear();
  }};
}

// Serialized into the target page before any plugin starts. Standard SDK URLs
// are already mount-relative. Some plugins also use root-relative HTTP paths.
export function nativeBrowser(win) {
  const {pathname:base,origin,href}=win.location;
  if(!/^\/dsh-native\/[a-f0-9]{32}\/$/.test(base))return;
  const scoped=input=>{
    const url=new URL(input,href);
    if(url.origin!==origin || !/^https?:$/.test(url.protocol) || url.pathname.startsWith(base))return;
    url.pathname=base+url.pathname.slice(1);
    return url.href;
  };
  const fetch=win.fetch.bind(win);
  win.fetch=async(input,init)=>{
    const request=input instanceof win.Request;
    const url=scoped(request?input.url:input);
    return fetch(!url ? input : request ? new win.Request(url,input) : url,init);
  };
  const xhr=win.XMLHttpRequest.prototype;
  const open=xhr.open;
  xhr.open=function(method,url,...args) {return open.call(this,method,scoped(url)??url,...args)};
}
