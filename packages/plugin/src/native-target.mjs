import {createConnection, isIP, Socket} from 'node:net';
import {networkInterfaces} from 'node:os';

const generation = value => typeof value==='string' && /^[0-9a-f]{32}$/.test(value);
const FRAME_BYTES = 128 * 1024;
const MAX_LINKS = 128;

function localHost(host) {
  return isIP(host) && (host==='127.0.0.1' || host==='::1' ||
    Object.values(networkInterfaces()).some(rows=>rows?.some(row=>row.address===host)));
}

// A WebSocket is already dedicated to one identity by the authenticated
// relay. No browser credential is issued. Only the opposite end of our
// live local connection may be admitted, after DSH's own source checks.
export function createNativeTarget(ctx,{roster,preferences,host,port}) {
  const connection=ctx.connection;
  const server=ctx.webServer;
  if(typeof connection?.authentication?.register!=='function' || typeof connection.createPeer!=='function' ||
     typeof roster!=='function' || typeof preferences?.permits!=='function' ||
     !localHost(host) || !Number.isInteger(port) || port<=0 || port>65535 ||
     (server && (server.protocol!=='http:' || server.host!==host || server.port!==port))) {
    throw new Error('Native DSH authentication unavailable');
  }
  const members=new Map(), links=new Set(), byPort=new Map(), owned=new WeakSet();
  const retiring=new Set();
  let closed=false;

  function grant(identity) {
    try {
      if(closed || !identity || !generation(identity.instance) || !generation(identity.toInstance))return;
      const r=roster();
      if(!r || !r.self || r.self===identity.from || r.instance!==identity.toInstance)return;
      const p=r.peers.find(x=>x.id===identity.from && x.instance===identity.instance);
      if(!p || p.native!==true || p.mutual!==true || !preferences.permits(r,p))return;
      return JSON.stringify([r.self,r.instance,r.registration,p.id,p.instance,p.registration]);
    } catch { return undefined; }
  }

  function retire(member) {
    if(members.get(member.identity.from)!==member)return;
    members.delete(member.identity.from);
    for(const link of links)if(link.member===member)link.end(true);
    if(!member.peer.signal.aborted){
      const done=Promise.resolve(member.peer.dispose()).catch(()=>{}).finally(()=>retiring.delete(done));
      retiring.add(done);
    }
  }

  function valid(member) {
    if(!member.peer.signal.aborted && member.grant===grant(member.identity))return true;
    retire(member);
    return false;
  }

  const unregister=connection.authentication.register({
    authenticate({socket,signal}) {
      if(closed || signal?.aborted || !(socket instanceof Socket) || socket.destroyed)return;
      const link=byPort.get(socket.remotePort);
      if(!link || link.ws.readyState!==1 || link.tcp.destroyed || link.tcp.connecting ||
         socket.localAddress!==link.tcp.remoteAddress || socket.localPort!==link.tcp.remotePort ||
         socket.remoteAddress!==link.tcp.localAddress || socket.remotePort!==link.tcp.localPort ||
         (link.inbound && link.inbound!==socket))return;
      if(!valid(link.member))return;
      link.inbound=socket;
      return link.member.peer;
    },
  });

  function accept(ws,identity) {
    const deny=()=>{ws.terminate();return false};
    const scope=grant(identity);
    if(!scope || ws.readyState!==1 || links.size>=MAX_LINKS)return deny();
    const {from,instance,toInstance}=identity;
    let member=members.get(from);
    if(member && !valid(member))member=undefined;
    if(!member){
      const peer=connection.createPeer({principal:{kind:'owner'}});
      if(peer.signal.aborted)return deny();
      member={identity:{from,instance,toInstance},grant:scope,peer};
      members.set(from,member);
      owned.add(peer);
      peer.signal.addEventListener('abort',()=>retire(member),{once:true});
    }

    const tcp=createConnection({host,port,noDelay:true});
    const link={member,tcp,ws,end};
    links.add(link);
    function end(abort=false) {
      if(!links.delete(link))return;
      if(byPort.get(link.port)===link)byPort.delete(link.port);
      tcp.destroy();
      if(abort)ws.terminate();
      else if(ws.readyState===1)ws.close();
    }
    tcp.once('connect',()=>{
      if(!links.has(link) || !valid(member))return;
      link.port=tcp.localPort;
      byPort.set(link.port,link);
    });
    tcp.once('close',()=>end());
    tcp.once('error',()=>end(true));
    ws.once('close',()=>end());
    ws.once('error',()=>end(true));

    // Keep the relay frame limit independent from HTTP bodies and upgraded
    // streams. TCP queues the first request until its connect event fires.
    ws.on('message',(data,binary)=>{
      if(!links.has(link))return;
      if(!binary || !Buffer.isBuffer(data) || data.length>4*1024*1024)return end(true);
      if(!tcp.write(data))ws.pause();
    });
    tcp.on('drain',()=>{if(links.has(link))ws.resume()});
    tcp.on('data',chunk=>{
      if(!links.has(link) || ws.readyState!==1)return end(true);
      tcp.pause();
      let offset=0;
      function next(error) {
        if(error || ws.readyState!==1)return end(true);
        if(!links.has(link))return;
        if(offset>=chunk.length)return tcp.resume();
        const start=offset;
        offset+=FRAME_BYTES;
        ws.send(chunk.subarray(start,offset),next);
      }
      next();
    });
    return true;
  }

  return {
    accept,
    owns:peer=>owned.has(peer),
    recheck(){ for(const member of members.values())valid(member); },
    async close(){
      if(closed)return;
      closed=true;
      for(const member of members.values())retire(member);
      await Promise.all([unregister(),...retiring]);
    },
  };
}
