import * as React from 'react';
import { createPortal } from 'react-dom';

const lang = t => t('localeTag')==='en' ? (_,en)=>en : zh=>zh;
export function createNotices(call,t) {
  const listeners=new Set();
  const text=lang(t);
  let toast='', timer;
  function show(message) {
    clearTimeout(timer);
    toast=message;
    listeners.forEach(f=>f());
    if (toast) timer=setTimeout(()=>show(''),6500);
  }
  async function send(peer,op) {
    if (!peer.maintenance) {
      show(text('该设备的旧版本收不到通知。请先在目标设备更新 DSH Relay 并重启。','This device cannot receive notices yet. Update DSH Relay locally and restart.'));
      return;
    }
    try {
      const reply=await call({op,target:peer.id,instance:peer.instance});
      if (reply?.received) show(peer.id+' · '+text('升级通知已送达，由目标设备处理。','Update notice delivered. The target handles installation.'));
    } catch(e) {
      show(e.code==='BUSY' ? text('操作频繁，请稍后重试。','Please retry later.') : text('未确认送达，请检查设备连接。','Delivery unconfirmed. Check the connection.'));
    }
  }
  return {
    get:()=>toast,subscribe:f=>{listeners.add(f);return ()=>listeners.delete(f);}, show,
    renderUpdate(peer) {
      if(peer.maintenance && !peer.mutual) return null;
      const title=(peer.maintenance?text('通知升级','Request update'):text('如何升级','How to update'))+(peer.version?' · '+peer.version:'');
      return <button type="button" data-rm-update={peer.id} className="rmAsk" title={title} aria-label={title+' · '+(peer.name || peer.id)}
        onClick={()=>send(peer,'updateNotice')}>{peer.maintenance?
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8m-3-3 3 3 3-3M2 10v3h12v-3"/></svg>:
          text('需升级','Update')}</button>;
    },
  };
}

export function UpdatePolicy({call,text}) {
  const [auto,set]=React.useState(null);
  const [error,setError]=React.useState(false);
  React.useEffect(()=>{
    let live=true;
    if(call) void call({op:'inbox'}).then(r=>{if(live)set(!!r.auto);},()=>{if(live)setError(true);});
    return ()=>{live=false;};
  },[call]);
  return <div style={{margin:'18px 0'}}>
    <label>{text('收到升级通知时','Update notices')}　<select data-relay-policy="" disabled={auto===null} value={auto?'auto':'manual'}
      onChange={async e=>{
        const enabled=e.target.value==='auto';
        try {await call({op:'autoUpdate',enabled,confirm:true});set(enabled);setError(false);}
        catch {setError(true);}
      }}>
      <option value="manual">{text('每次确认','Ask every time')}</option>
      <option value="auto">{text('空闲自动升级并重启','Update & restart when idle')}</option>
    </select></label>
    <p>{error ? text('无法读取或保存升级偏好。','Could not load or save update policy.') :
      text('自动升级只响应允许控制本机的组内设备。需要本机指定可信版本和宿主重启支持。本地安装包需手动更新。',
      'Automatic updates only respond to trusted devices. A local release and host restart support are required. File installations require manual updates.')}</p>
  </div>;
}

function resultText(state,text) {
  return ({
    busy:text('有任务正在运行，空闲后重试。','Busy. Will retry when idle.'),
    unsupported:text('此安装方式或版本不支持自动升级。请在本机更新 DSH Relay 并重启。','Automatic installation unavailable. Update DSH Relay locally and restart.'),
    current:text('已是本机指定的版本。','Already at the configured version.'),
    applied:text('已升级并生效。','Update applied.'),
    'restart-required':text('已安装，请在本机重启 DSH。','Installed. Restart DSH locally.'),
    restarting:text('已升级，正在重启。','Updated. Restarting.'),
  })[state] || text('升级未完成，请检查本机插件管理。','Update incomplete. Check the local plugin manager.');
}

export function NoticeArea({call,notices,t}) {
  const text=lang(t);
  const toast=React.useSyncExternalStore(notices.subscribe,notices.get);
  const [box,setBox]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const seq=React.useRef(0);
  const refresh=async()=>{
    const n=++seq.current;
    try {const r=await call({op:'inbox'});if(seq.current===n)setBox(r);}
    catch {if(seq.current===n)setBox(null);}
  };
  React.useEffect(()=>{
    const poll=()=>{if(!document.hidden)void refresh();};
    const timer=setInterval(poll,3000);
    document.addEventListener('visibilitychange',poll);
    poll();
    return ()=>{clearInterval(timer);seq.current++;document.removeEventListener('visibilitychange',poll);};
  },[call]);
  const q=box?.items?.[0];
  const decide=async op=>{
    if(busy)return;
    setBusy(true);
    try {
      await call({op,target:q?.from,instance:q?.instance,noticeId:q?.id,confirm:true});
    } catch {notices.show(text('操作失败，申请可能已失效。','Action failed. The request may have expired.'));}
    finally {await refresh();setBusy(false);}
  };
  if(!q && !toast && !box?.result) return null;
  return createPortal(<aside data-relay-notices="" aria-live="polite">
    <style>{css}</style>
    {toast && <div role="status">
      <button type="button" data-relay-dismiss-toast="" aria-label={text('关闭提示','Dismiss message')+' · '+toast}
        onClick={()=>notices.show('')}><span>{toast}</span><span aria-hidden="true">×</span></button>
    </div>}
    {q ? <div key={q.id} data-relay-incoming={q.op}>
      <strong>{text('升级提醒','Update notice')} · {q.from}</strong>
      <p>{q.accepted ? text('等待任务结束，空闲后重试。','Waiting for idle.') :
        text('检查本机指定的 DSH Relay 版本。空闲时安装，按需重启。','Check the locally configured DSH Relay release, install when idle and restart if needed.')}</p>
      <footer>
        <button disabled={busy} onClick={()=>decide('decline')}>{text('拒绝','Decline')}</button>
        {!q.accepted && <button data-relay-upgrade="" disabled={busy} onClick={()=>decide('acceptUpdate')}>{text('空闲时升级并重启','Update and restart when idle')}</button>}
      </footer>
    </div> : box?.result && <div data-relay-update-state={box.result.state}>
      {resultText(box.result.state,text)}
      <footer><button disabled={busy} onClick={()=>decide('dismissUpdate')}>{text('知道了','Dismiss')}</button></footer>
    </div>}
  </aside>,document.body);
}
const css=`
[data-relay-notices]{position:fixed;right:16px;bottom:18px;width:min(340px,calc(100vw - 32px));z-index:10004;pointer-events:auto;display:grid;gap:8px;max-height:85vh;overflow:auto}
[data-relay-notices]>div{background:var(--dsw-alias-bg-layer-1,Canvas);color:var(--dsw-alias-label-primary,CanvasText);border:1px solid #8885;border-radius:14px;box-shadow:0 6px 24px #0002;padding:16px;font:13px/1.55 system-ui;overflow-wrap:anywhere}
body[data-ds-dark-theme] [data-relay-notices]{color-scheme:dark}
[data-relay-notices] p{margin:7px 0 12px}
[data-relay-notices] footer{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
[data-relay-notices] button,[data-relay-notices] select{cursor:pointer;color:inherit;font:inherit;border:1px solid #8885;border-radius:7px;padding:5px 10px;background:transparent}
[data-relay-notices] select{width:100%}
[data-relay-notices] option{background:Canvas;color:CanvasText}
[data-relay-notices] button:last-child:not(:only-child){background:#2460bc;color:white;border-color:transparent}
[data-relay-notices] :disabled{opacity:.55;cursor:default}
[data-relay-notices] [data-relay-dismiss-toast]{display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px;border:0;padding:0;text-align:start;overflow-wrap:anywhere}
[data-relay-dismiss-toast] [aria-hidden]{font-size:20px;line-height:1}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  /* Match the Host's visible viewport while the software keyboard is open. */
  [data-relay-notices]{
    --rn-height:var(--dsha-mobile-visible-vh,100dvh);
    --rn-gap:calc(env(safe-area-inset-top,0px) + min(64px,var(--rn-height) / 8));
    top:calc(var(--dsha-mobile-viewport-top,0px) + var(--rn-gap));bottom:auto;
    right:calc(10px + env(safe-area-inset-right,0px));
    width:min(360px,100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));
    max-height:calc(var(--rn-height) - var(--rn-gap) - env(safe-area-inset-bottom,0px) - 10px);
    overscroll-behavior:contain;grid-template-columns:minmax(0,1fr)
  }
  [data-relay-notices]>div{padding:12px;font-size:14px}
  [data-relay-notices]>[role=status]{padding-block:4px}
  [data-relay-notices] button{min-height:44px;min-width:44px;white-space:normal}
  [data-relay-notices] footer{flex-wrap:wrap}
}
`;
