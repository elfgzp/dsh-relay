import { randomInt } from 'node:crypto';

const TTL=300_000;
const ok=value=>({ok:true,value});
const fail=code=>({ok:false,code});

// Only authenticated control links reach this state machine. Pair codes are
// transient, single-use and unrelated to the public HTTP PIN or device keys.
export function createPairing({registry,pairs,save,online,now=Date.now}) {
  const codes=new Map(), connected=new Map(), failures=new Map();
  const paired=(host,other)=>!!host && !!other && host!==other && !!host.registration && !!other.registration &&
    pairs().some(pair=>pair.includes(host.registration) && pair.includes(other.registration));
  const members=host=>registry().filter(p=>paired(host,p));
  function disconnect(host) {
    codes.delete(host.registration);
    connected.delete(host.registration);
  }
  function handle(host,request) {
    if(!host?.registration || !registry().includes(host) || !online(host.id)) return fail('OFFLINE');
    const key=host.registration, time=now();
    for(const [id,entry] of codes) if(entry.expiresAt<=time) codes.delete(id);
    for(const [id,entry] of failures) if(entry.until<=time) failures.delete(id);
    const group=members(host);
    switch(request?.op) {
      case 'status':
        return ok({self:{id:host.id,registration:key},issued:codes.get(key) || null,
          connected:connected.get(key) || null,
          members:group.map(p=>({id:p.id,registration:p.registration,online:online(p.id)}))});
      case 'generate': {
        let code;
        do { code=String(randomInt(100_000_000)).padStart(8,'0'); }
        while([...codes.values()].some(v=>v.code===code));
        const issued={code,expiresAt:time+TTL};
        connected.delete(key);
        codes.set(key,issued);
        return ok(issued);
      }
      case 'cancel':
        disconnect(host);
        return ok({cancelled:true});
      case 'connect': {
        const attempts=failures.get(key) || {count:0,until:time+TTL};
        if(attempts.count>=5)return fail('BUSY');
        failures.set(key,attempts);
        attempts.count++;
        if(typeof request.code!=='string' || !/^\d{4}[ -]?\d{4}$/.test(request.code))return fail('INVALID');
        const code=request.code.replace(/[- ]/,'');
        const target=registry().find(p=>codes.get(p.registration)?.code===code);
        if(!target || host===target || !online(target.id) || (request.target && request.target!==target.id)) return fail('DENIED');
        const existing=members(target);
        // A code joins a single device to the issuer's group. Never silently
        // bridge two groups or import a third party from a controller.
        if(group.length && !paired(host,target))return fail('ALREADY_GROUPED');
        const next=[...pairs()];
        for(const p of [target,...existing]) if(p!==host && !paired(host,p)) next.push([key,p.registration]);
        try {save(next);} catch {return fail('UNAVAILABLE');}
        failures.delete(key);
        for(const p of [host,target,...existing]) disconnect(p);
        connected.set(target.registration,host.id);
        connected.set(key,target.id);
        return ok({connected:target.id});
      }
      case 'unpair': {
        const target=[host,...group].find(p=>p.id===request.target && p.registration===request.registration);
        if(!target || !group.length)return fail('DENIED');
        try {save(pairs().filter(pair=>!pair.includes(target.registration)));}
        catch {return fail('UNAVAILABLE');}
        for(const p of [host,...group]) disconnect(p);
        return ok({removed:target.id});
      }
      default:return fail('INVALID');
    }
  }
  return {handle,paired,disconnect};
}
