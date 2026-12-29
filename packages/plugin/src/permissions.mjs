import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Stable relay-issued registrations are public identities, not credentials.
// Never match an old grant using a client id, name or hostname alone.
export function createPreferences(file, url) {
  let state = {schema:2,blocked:[],auto:false};
  try {
    const parsed=JSON.parse(readFileSync(file,'utf8'));
    if (parsed.schema!==2 || !Array.isArray(parsed.blocked)) throw new Error();
    state=parsed;
  } catch (e) {
    // A damaged preference file must not silently lift local exclusions.
    if (e.code!=='ENOENT') state=null;
  }
  const valid=x=>typeof x==='string' && /^[a-f0-9]{32}$/.test(x);
  function scope(r) {
    try {
      const relay=new URL(url());
      if (relay.protocol!=='https:' || !valid(r.registration)) return '';
      return JSON.stringify([relay.origin,r.self,r.registration]);
    } catch { return ''; }
  }
  function save(next) {
    const tmp=file+'.'+randomUUID();
    try {
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      writeFileSync(tmp, JSON.stringify(next), {mode:0o600,flag:'wx'});
      renameSync(tmp,file);
      state=next;
    } finally { rmSync(tmp,{force:true}); }
  }
  return {
    allowed(r,p) { return !!state && !!scope(r) && valid(p?.registration); },
    permits(r,p) {
      return this.allowed(r,p) && p.mutual===true &&
        !state.blocked.some(x=>x.scope===scope(r) && x.id===p.id && x.registration===p.registration);
    },
    setControl(r,p,enabled) {
      if (!this.allowed(r,p) || !p.mutual) throw new Error('Unknown device');
      const key=scope(r);
      const blocked=state.blocked.filter(x=>x.scope!==key || x.id!==p.id);
      if(!enabled)blocked.push({scope:key,id:p.id,registration:p.registration});
      save({...state,blocked});
    },
    automatic(r) { return !!scope(r) && state?.auto===scope(r); },
    setAutomatic(r,on) {
      if (!state || (on && !scope(r))) throw new Error('Unavailable registration');
      save({...state,auto:on?scope(r):false});
    },
    reset() { save({schema:2,blocked:[],auto:false}); },
  };
}

// A notice has no free-form payload. Only the local owner can decide it.
// An automatic update additionally is limited to paired, locally permitted peers.
export function createInbox({preferences,updater,roster}) {
  const pending=new Map();
  let running=false, result=null;
  function clean(r) {
    for (const [id,q] of pending) {
      if (q.expiresAt<=Date.now() || q.destination!==r.instance ||
        !r.peers.some(p=>p.id===q.from && p.instance===q.instance && preferences?.permits(r,p))) pending.delete(id);
    }
  }
  function find(request) {
    const q=pending.get(request.noticeId);
    if (!q || q.from!==request.target || q.instance!==request.instance) throw Object.assign(new Error(),{code:'DENIED'});
    return q;
  }
  async function run(q) {
    if (running || !pending.has(q.id) || q.op!=='updateNotice') return;
    running=true;
    try {
      const r=roster();
      clean(r);
      const p=r.peers.find(p=>p.id===q.from && p.instance===q.instance);
      if (!pending.has(q.id) || !p || !(q.accepted || (preferences?.automatic(r) && preferences.permits(r,p)))) return;
      const reply=await updater?.run();
      const state=reply?.state || 'unsupported';
      result={state,from:q.from};
      if (state!=='busy') pending.delete(q.id);
    } catch { result={state:'failed',from:q.from}; pending.delete(q.id); }
    finally {running=false;}
  }
  return {
    clean,find,remove:id=>pending.delete(id),
    clear(){pending.clear();result=null;},
    async tick(){
      if (!pending.size || running) return;
      for (const q of pending.values()) if(q.op==='updateNotice') await run(q);
    },
    async push(r,p,body) {
      if (!p?.maintenance || !preferences?.permits(r,p) || body.op!=='updateNotice' || Object.keys(body).length!==1) throw Object.assign(new Error(),{code:'DENIED'});
      const existing=[...pending.values()].find(q=>q.from===p.id && q.op===body.op);
      if (existing) return {received:true};
      if (pending.size>=16) throw Object.assign(new Error(),{code:'BUSY'});
      const q={id:randomUUID(),op:body.op,from:p.id,instance:p.instance,destination:r.instance,expiresAt:Date.now()+15*60_000};
      pending.set(q.id,q);
      if (q.op==='updateNotice') {result=null;void run(q);}
      return {received:true};
    },
    async owner(r,p) {
      if (p.op==='inbox') return {items:[...pending.values()],auto:!!preferences?.automatic(r),result};
      if (p.op==='dismissUpdate') { result=null;return {ok:true}; }
      if (p.op==='autoUpdate' && p.confirm===true && typeof p.enabled==='boolean' && preferences) {
        preferences.setAutomatic(r,p.enabled);
        return {ok:true};
      }
      if (p.op==='decline') { pending.delete(find(p).id); return {ok:true}; }
      if (p.op==='acceptUpdate' && p.confirm===true) {
        const q=find(p);
        if (q.op==='updateNotice' && !q.accepted && !running) {
          q.accepted=true;
          await run(q);
          return {ok:true};
        }
      }
      throw Object.assign(new Error(),{code:'DENIED'});
    },
  };
}
