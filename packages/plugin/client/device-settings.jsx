import * as React from 'react';
import { UpdatePolicy } from './notices.jsx';

export function DeviceSettings({call,text,target,index,desk}) {
  const [status,setStatus]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const [code,setCode]=React.useState('');
  const [problem,setProblem]=React.useState('');
  const [disconnected,setDisconnected]=React.useState(false);
  const ticket=React.useRef(0);
  const membership=React.useRef(null);
  const refresh=async()=>{
    const n=++ticket.current;
    try {
      const r=await call({op:'pair',action:'status'});
      if(n!==ticket.current)return;
      const key=JSON.stringify(r.members.map(p=>[p.id,p.registration,p.allowControl]));
      if(membership.current!==key) {
        membership.current=key;
        if(index.get().devices) void index.refresh();
        void desk.sync();
      }
      setStatus(r);setDisconnected(false);
    } catch {
      if(n===ticket.current){setDisconnected(true);setStatus(null);}
    }
  };
  React.useEffect(()=>{
    const poll=()=>{if(!document.hidden)void refresh();};
    const timer=setInterval(poll,2200);
    void refresh();
    document.addEventListener('visibilitychange',poll);
    return ()=>{clearInterval(timer);ticket.current++;document.removeEventListener('visibilitychange',poll);};
  },[call]);
  React.useEffect(()=>{setCode('');setProblem('');},[target]);
  const run=async p=>{
    if(busy)return;
    setProblem('');setBusy(true);
    try {
      await call(p);
      if(p.action==='connect')setCode('');
    } catch(e) {
      setProblem(({
        BUSY:text('尝试次数过多。请等待 5 分钟后再试。','Too many attempts. Retry in five minutes.'),
        DENIED:text('设备码无效、已过期或设备不匹配。','Code expired, invalid or from a different device.'),
        ALREADY_GROUPED:text('请由组内设备生成设备码，在要加入的新设备上输入。','Generate a code on a group member and enter it on the new device.'),
      })[e.code] || text('未完成操作，请检查设备和中继连接。','Action failed. Check the relay connection.'));
    } finally {await refresh();setBusy(false);}
  };
  const pair=(action,extra)=>run({op:'pair',action,...extra});
  if(!status)return <p>{disconnected ? text('设备管理不可用，请检查中继版本和连接。','Check relay version and connection.') : text('读取设备…','Loading devices…')}</p>;
  const {issued,self,members,connected}=status;
  const destination=target && !members.some(m=>m.id===target) && target!==self.id ? target : '';
  const remove=p=>{
    if(window.confirm(text('将 '+p.id+' 移出设备组？它将与所有组内设备断开互访。','Remove '+p.id+' from this group? It will lose access to all group members.')))
      void pair('unpair',{target:p.id,registration:p.registration,confirm:true});
  };
  return <div className="dpManage">
    <style>{css}</style>
    <p>{text('本机','This computer')} · <b>{self.id}</b></p>
    {connected && <div role="status" className="dpSuccess">{text('连接成功','Connected')} · {connected}</div>}
    <div className="dpJoin">
      <div>
        <strong>{text('让其他设备加入','Invite a device')}</strong>
        <p>{text('仅给可信设备。新成员默认与全组互通。启用原生会话后，可使用彼此完整的 DSH，包括模型、插件、文件工具和设置。','Only share with trusted devices. Native access allows all group members to use each other’s full DSH, including models, plugins, file tools and settings.')}</p>
        {issued ? <>
          <b className="dpCode" data-pair-code="">{issued.code.slice(0,4)}-{issued.code.slice(4)}</b>
          <p>{text('一次有效，剩余 ','Single use · ')}{Math.max(0,Math.ceil((issued.expiresAt-Date.now())/1000))} s</p>
          <button disabled={busy} onClick={()=>pair('cancel')}>{text('取消设备码','Cancel code')}</button>
        </> : <button data-pair-generate="" disabled={busy} onClick={()=>pair('generate')}>{text('生成设备码','Generate code')}</button>}
      </div>
      <div>
        <strong>{destination?text('连接到 ','Connect to ')+destination:text('连接其他设备','Join another device')}</strong>
        <p>{text('输入可信设备生成的设备码。加入后默认与全组双向互通，启用原生会话的设备可相互使用完整 DSH。网页访问密码单独管理。','Enter a trusted device’s code. Joining enables mutual access across the group, including full DSH on native-enabled devices. Web PINs remain separate.')}</p>
        <form onSubmit={e=>{
          e.preventDefault();
          if(busy || code.length!==8)return;
          if(window.matchMedia('(pointer:coarse)').matches)e.currentTarget.elements.deviceCode.blur();
          void pair('connect',{code,...(destination?{target:destination}:{})});
        }}>
          <input data-pair-input="" name="deviceCode" inputMode="numeric" enterKeyHint="go" autoComplete="off" aria-label={text('设备码','Device code')} placeholder="0000-0000"
            value={code.length>4?code.slice(0,4)+'-'+code.slice(4):code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,8))}/>
          <button data-pair-submit="" className="rdPrimary" type="submit" disabled={busy || code.length!==8}>{text('连接','Connect')}</button>
        </form>
      </div>
    </div>
    {busy && <p role="status">{text('正在处理…','Working…')}</p>}
    {problem && <p role="alert">{problem}</p>}
    <h3>{text('哪些设备可以控制本机','Who can control this computer')}</h3>
    <p>{text('默认允许全部组员。取消勾选后，对方不能访问本机会话，你仍可以连接对方。','All group members are allowed by default. Turning one off blocks its access to this computer only.')}</p>
    {members.length===0 && <p>{text('还没有连接其他设备。','No other devices connected.')}</p>}
    {members.map(p=><div key={p.registration} className="dpMember" data-pair-member={p.id}>
      <label><input type="checkbox" checked={!!p.allowControl} data-pair-allow={p.id} disabled={busy}
        onChange={e=>run({op:'control',target:p.id,registration:p.registration,enabled:e.target.checked,confirm:true})}/>
        <span><b>{p.id}</b> · {p.online?text('在线','Online'):text('离线','Offline')}</span></label>
      <button data-pair-remove={p.id} onClick={()=>remove(p)} disabled={busy}>{text('移出组','Remove')}</button>
    </div>)}
    {!!members.length && <button className="dpLeave" disabled={busy} onClick={()=>remove(self)}>{text('本机退出设备组','Leave group')}</button>}
    <UpdatePolicy call={call} text={text}/>
  </div>;
}
const css=`
.dpManage p{line-height:1.6;color:var(--dsw-alias-label-secondary,inherit);margin:6px 0 12px;overflow-wrap:anywhere}
.dpManage h3{font-size:15px;margin:22px 0 4px}
.dpManage .dpJoin{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:10px;margin-top:16px}
.dpJoin>div{border:1px solid var(--rd-line,#8884);border-radius:12px;padding:15px;display:flex;flex-direction:column;align-items:start;min-width:0}
.dpJoin>div>strong{overflow-wrap:anywhere}
.dpJoin form,.dpMember,.dpMember label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dpJoin form,.dpJoin>div>button{margin-top:auto}
.dpJoin input,.dpCode{font:600 18px/1.5 ui-monospace,monospace;letter-spacing:.08em}
.dpJoin input{background:transparent;width:146px;color:inherit;padding:4px 9px;border-radius:7px;border:1px solid #8887}
.dpCode{user-select:all;font-size:24px}
.dpManage .dpSuccess{color:var(--rd-blue,#3273d4);font-weight:600;overflow-wrap:anywhere}
.dpMember{padding:9px 0;border-bottom:1px solid var(--rd-line,#8884);justify-content:space-between;overflow-wrap:anywhere}
.dpMember label{cursor:pointer}
.dpMember input[type=checkbox]{width:16px;height:16px;accent-color:#2768c6}
.dpManage .dpLeave{margin-top:12px}
@media (max-width:700px), (max-width:1023px) and (pointer:coarse){
  [data-dsh-session-desk] .dpManage :is(button,select,[data-pair-input]),.dpMember label{min-height:44px}
  [data-dsh-session-desk] .dpManage select{font-size:16px;margin-top:5px}
  .dpManage .dpJoin>div{padding:12px}
  .dpManage .dpJoin form{display:grid;width:100%;grid-template-columns:minmax(0,1fr) auto;gap:8px;scroll-margin-block:12px}
  .dpJoin [data-pair-input]{width:100%;font-size:16px}
  .dpMember{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:5px 0}
  .dpMember label{flex-wrap:nowrap;gap:8px}
  .dpMember input[type=checkbox]{flex:none;width:20px;height:20px;margin:0}
}
`;
