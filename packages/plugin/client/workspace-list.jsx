import * as React from 'react';
import {createPortal} from 'react-dom';
import {deviceColors} from './device-colors.js';
import {Computer} from './session-desk.jsx';
import {bookmarkKey, capture, loadPosition, resolvePosition, savePosition} from './session-bookmarks.js';

const preference = 'dsh-relay.session-list.mode';
function preferredMode(scope) {
  try {
    const mode = window.localStorage.getItem(scope ? scope+'.mode' : preference);
    if (mode === 'flat' || mode === 'machines') return mode;
  } catch { /* Storage may be disabled. */ }
  return 'native';
}

function DeviceTip({anchor,name,dismiss,touch}) {
  const bubble = React.useRef(null);
  // The sidebar scrolls and clips its contents. Position just the active hint
  // against the viewport, including after the index refreshes and reorders rows.
  function position(){
    const rect = anchor.getBoundingClientRect();
    const el = bubble.current;
    const {width,height} = el.getBoundingClientRect();
    if(touch){
      el.style.left = Math.max(8,Math.min(window.innerWidth-width-8,rect.right-width))+'px';
      el.style.top = (rect.top>height+14?rect.top-height-6:rect.bottom+6)+'px';
      return;
    }
    const left = rect.right + 10 + width <= window.innerWidth-8 ? rect.right+10 : rect.left-width-10;
    el.style.left = Math.max(8,left)+'px';
    el.style.top = Math.max(8,Math.min(rect.top+(rect.height-height)/2,window.innerHeight-height-8))+'px';
  }
  React.useLayoutEffect(position);
  React.useEffect(()=>{
    const hide = () => dismiss(null);
    const key = e => {if(e.key==='Escape' || e.key==='Tab') hide();};
    const outside = e => {if(!anchor.contains(e.target)) hide();};
    const focus = e => {if(!e.target.contains(anchor)) hide();};
    // Tab can scroll a newly focused row into view after the focus event.
    const scroll = () => {
      const list = anchor.closest('[data-sidebar-list-area]');
      if(touch || !list || !anchor.closest(':focus-visible')) return hide();
      const box = list.getBoundingClientRect(), rect = anchor.getBoundingClientRect();
      if(rect.bottom<=box.top || rect.top>=box.bottom) return hide();
      position();
    };
    window.addEventListener('scroll',scroll,true);
    window.addEventListener('resize',hide);
    window.addEventListener('blur',hide);
    document.addEventListener('keydown',key);
    const pointer = touch ? 'pointerdown' : 'pointermove';
    document.addEventListener(pointer,outside,true);
    document.addEventListener('focusin',focus);
    return ()=>{
      window.removeEventListener('scroll',scroll,true);
      window.removeEventListener('resize',hide);
      window.removeEventListener('blur',hide);
      document.removeEventListener('keydown',key);
      document.removeEventListener(pointer,outside,true);
      document.removeEventListener('focusin',focus);
    };
  },[anchor,dismiss,touch]);
  return createPortal(<span data-rm-tooltip="" role="tooltip" ref={bubble} dir="auto">{name}</span>,document.body);
}

function SessionRow({row,title,name,flat,selected,open,color,touch}) {
  const [anchor,setAnchor] = React.useState(null);
  const icon = React.useRef(null);
  const peer = row.peer;
  const hide = () => setAnchor(null);
  const route = {'data-desk-session':row.id,'data-session-machine':peer.id};
  const label = flat ? title+' · '+name : undefined;
  const caption = <span className="rmTitle">{title}</span>;
  const glyph = flat && (peer.local ? <Computer size={15}/> :
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 19h10.5a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 5.4 9.3 5 5 0 0 0 7 19Z"/>
        </svg>);
  if(flat && touch) return <div className="rmRow" {...route} data-selected={selected || undefined}>
    <button type="button" className="rmOpen" aria-pressed={selected} aria-label={label}
      onClick={()=>open(row)}>{caption}</button>
    <button type="button" className="rmDevice" data-kind={peer.local?'local':'remote'} style={color}
      aria-label={name} aria-expanded={!!anchor} onBlur={hide}
      onClick={e=>setAnchor(anchor ? null : e.currentTarget)}>{glyph}</button>
    {anchor && <DeviceTip touch anchor={anchor} name={name} dismiss={setAnchor}/>}
  </div>;
  return <button type="button" className="rmRow" {...route} aria-pressed={selected} aria-label={label}
    title={[name,row.workspaceName,title].filter(Boolean).join(' / ')}
    onFocus={e=>{if(flat && e.currentTarget.matches(':focus-visible')) setAnchor(icon.current);}}
    onBlur={hide} onClick={()=>{hide();open(row);}}>
    {caption}
    {flat && <span className="rmDevice" style={color} data-kind={peer.local?'local':'remote'} ref={icon}
      aria-hidden="true" title="" onPointerLeave={hide}
      onPointerMove={e=>{if(!anchor && e.pointerType!=='touch') setAnchor(e.currentTarget);}}>{glyph}</span>}
    {flat && anchor && <DeviceTip anchor={anchor} name={name} dismiss={setAnchor}/>}
  </button>;
}

// DSH exposes a header action, but no list provider. Render into its marked
// scroll area and keep the native tree mounted. On other layouts leave it alone.
export function WorkspaceList({desk,index,t,busy,onOpen,onLocal,onLocalNew,self,relayOrigin,renderUpdate}) {
  const text = t?.('localeTag') === 'en' ? (_, en) => en : zh => zh;
  const label = text('会话展示方式','Session list view');
  const button = React.useRef(null);
  const [area, setArea] = React.useState(null);
  const scope = bookmarkKey(relayOrigin,self);
  const [viewMode, setMode] = React.useState(()=>({scope,mode:preferredMode(scope)}));
  const mode = viewMode.scope === scope ? viewMode.mode : preferredMode(scope);
  const startup = React.useRef({scope, position: null, initialized:false});
  const [status,setStatus] = React.useState('');
  const [folded,fold] = React.useState({});
  const [creating,setCreating] = React.useState('');
  const [depth, setDepth] = React.useState({});
  const [limit,setLimit] = React.useState(80);
  const snap = React.useSyncExternalStore(index.subscribe,index.get);
  const state = React.useSyncExternalStore(desk.subscribe,desk.get);
  const active = !!area && mode !== 'native';
  React.useEffect(()=>{
    const header = button.current?.closest('[data-sidebar-workspace-header]');
    const region = header?.parentElement?.querySelector(':scope > [data-sidebar-list-area]');
    if (region && region.parentElement === header.parentElement) setArea(region);
  },[]);
  React.useEffect(()=>{
    const view = window.matchMedia('(min-width: 1024px), (min-width: 901px) and (pointer: fine)');
    const sync = () => desk.sidebar(active && view.matches);
    sync();
    view.addEventListener('change',sync);
    return ()=>{view.removeEventListener('change',sync);desk.sidebar(false);};
  },[active,desk]);
  // Never persist the desk itself. Unmounting the main panel also calls hide(),
  // so only an explicit last-tab close should remove a previous position.
  React.useEffect(()=>{
    if (!scope || !active) return;
    if (!startup.current.initialized && startup.current.scope === scope) {
      startup.current = {scope, initialized:true, position:loadPosition(scope)};
    }
    let previous = null;
    const save = () => {
      const s = desk.get();
      if (!s.inView || s.preview || s.preferences || s.devices?.self !== self) return;
      const position = capture(s);
      const encoded = JSON.stringify(position);
      if (encoded === previous || (!position && (!previous || s.panes.length))) return;
      previous = encoded;
      startup.current.position = null;
      savePosition(scope,position);
    };
    save();
    const off = desk.subscribe(save);
    const cancel = event => {
      if (!event.target?.closest?.('[data-relay-index]')) startup.current.position = null;
    };
    document.addEventListener('pointerdown',cancel,true);
    document.addEventListener('keydown',cancel,true);
    return () => {
      off();
      document.removeEventListener('pointerdown',cancel,true);
      document.removeEventListener('keydown',cancel,true);
    };
  },[active,desk,scope,self]);
  React.useEffect(()=>{
    const start = startup.current;
    if (!active || !scope || start.scope !== scope || !start.position) return;
    if (state.inView || state.panes.length) { start.position = null; return; }
    const resume = resolvePosition(start.position,snap,self);
    if (resume && !document.hidden) {
      start.position = null;
      onOpen('',false,null,resume);
    }
  },[active,scope,snap,self,state.inView,state.panes.length,onOpen]);

  const openIds = state.panes.map(p=>p.sessionId || '').join('/');
  React.useEffect(()=>{
    if (!active) return;
    let stopped = false, timer;
    const refresh = async () => {
      clearTimeout(timer);
      if (!document.hidden) await index.refresh();
      if (!stopped) timer = setTimeout(refresh, 9000);
    };
    void refresh();
    document.addEventListener('visibilitychange',refresh);
    return () => {
      stopped=true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',refresh);
      index.clear();
    };
  },[active,index,self]);
  React.useEffect(()=>{
    if (!active || !openIds) return;
    const timer = setTimeout(()=>index.refresh(),600);
    return ()=>clearTimeout(timer);
  },[openIds,active,index]);

  function choose(value) {
    if (value === 'native') startup.current = {scope, initialized:true, position:null};
    setMode({scope,mode:value});
    setLimit(80);
    setStatus('');
    setCreating('');
    if (area) area.scrollTop=0;
    try { window.localStorage.setItem(scope ? scope+'.mode' : preference,value); } catch { /* In-memory preference only. */ }
  }
  const toggle = () => {
    if (!area) return onOpen();
    choose(active ? 'native' : 'machines');
  };
  const alert = text('会话暂不可用，请刷新列表。','Session unavailable. Refresh the list.');
  const open = async row => {
    startup.current.position = null;
    setStatus('');
    try {
      if (row.peer.local && !state.inView) {
        if (row.id) onLocal(row.id);
        else await onLocalNew(row.workspaceId);
      } else {
        onOpen('',false,{id:row.id,workspaceId:row.workspaceId,peer:{id:row.peer.id,instance:row.peer.instance}});
      }
    } catch { setStatus(alert); }
  };
  const machine = p=>p.name || p.id;
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  const colors = deviceColors((snap.groups || []).map(g=>g.peer));
  const rowButton = (row, flat) => {
    const title = row.title || text('未命名会话','Untitled');
    const peer = row.peer;
    const selected = state.inView && state.panes.some(p => state.visible.includes(p.key) &&
      p.target===peer.id && p.instance===peer.instance && p.sessionId===row.id && p.workspaceId===row.workspaceId);
    return <SessionRow key={JSON.stringify([peer.id,row.workspaceId,row.id])}
      row={row} touch={touch} color={colors.get(peer.id)} title={title} name={machine(peer)} flat={flat} selected={selected} open={open}/>;
  };
  const more = g=> g.next && <button key={g.peer.id} className="rmMore" disabled={g.loading}
    onClick={()=>index.more(g.peer.id)}>{text('加载更多','Load more')} · {machine(g.peer)}</button>;
  const info = g=> !g.peer.online ? text('离线','Offline') : !g.peer.capable ? text('需升级','Update') :
    g.error==='DENIED' ? (g.peer.mutual ? text('对方已限制','Restricted') : text('未连接','Not connected')) : g.error ? text('重试','Retry') : '';
  const rank = p => p.local ? 0 : !p.online ? 3 : !p.capable ? 2 : 1;
  const groups = [...(snap.groups || [])].sort((a,b)=>rank(a.peer)-rank(b.peer));
  const rows = snap.rows || [];
  const updates = peer => !peer.local && peer.online && renderUpdate?.(peer);
  const canPair = peer => !peer.local && peer.online && peer.pairing === true && peer.mutual !== true;
  const connect = peer => canPair(peer) &&
    <button type="button" className="rmConnect" data-rm-connect={peer.id} onClick={()=>onOpen(peer.id,true)}>
      {text('连接','Connect')}</button>;
  const hint = text('尚未连接，请在设备管理中输入设备码。','Enter the device code under Device management to connect.');
  const action = <button type="button" ref={button} disabled={!!busy} title={label} aria-label={label}
    aria-expanded={active} aria-pressed={active} data-dsh-device-icon="" onClick={toggle}
    style={active?{color:'var(--dsw-alias-brand-primary,#457edf)'}:undefined}><Computer/></button>;
  if (!active) return action;
  return <>{action}{createPortal(<div data-relay-index={mode}>
    <style>{css}</style>
    <div className="rmModes">
      <div role="group" aria-label={label}>
        <button data-rm-mode="flat" aria-pressed={mode==='flat'} onClick={()=>choose('flat')}>{text('平铺','Flat')}</button>
        <button data-rm-mode="machines" aria-pressed={mode==='machines'} onClick={()=>choose('machines')}>{text('按机器','By device')}</button>
      </div>
      <button className="rmSettings" data-rm-settings="" onClick={()=>onOpen('',true)}>{text('设备管理','Device management')}</button>
    </div>
    {status && <div role="alert">{status}</div>}
    {snap.error && <button className="rmMore" onClick={()=>index.refresh()}>{text('重新连接','Reconnect')}</button>}
    {!groups.length && !snap.error && <p>{text('读取会话…','Loading…')}</p>}
    {mode==='flat' ? <>
      {groups.map(g=>{
        const action=!g.peer.maintenance && updates(g.peer), pair=connect(g.peer);
        return (action || pair) ? <div key={g.peer.id} className="rmHeading"><span style={{flex:1}}>{machine(g.peer)}</span>{pair}{action}</div> : null;
      })}
      {rows.slice(0,limit).map(r=>rowButton(r,true))}
      {limit<rows.length ? <button className="rmMore" onClick={()=>setLimit(limit+80)}>{text('显示更多','Show more')}</button> : groups.map(more)}
      {!rows.length && !snap.loading && <p>{text('暂无可见会话','No sessions available')}</p>}
      {groups.some(g=>g.error==='DENIED' && !g.peer.mutual) && <p>{hint}</p>}
    </> : groups.map(g=>{
      const peer=g.peer, name=machine(peer), msg=info(g);
      const expanded=folded[peer.id]===undefined ? !msg : !folded[peer.id];
      const count=depth[peer.id] || 6;
      const ready=peer.online && peer.capable && !canPair(peer) && !g.error;
      const newChat = w => {setCreating('');void open({peer,workspaceId:w.id,workspaceName:w.name});};
      return <section className="rmMachine" key={peer.id} data-rm-host={peer.id}>
        <div className="rmHeading">
          <button className="rmFold" data-desk-device={peer.id} title={peer.id} aria-expanded={expanded}
            onClick={()=>fold({...folded,[peer.id]:expanded})}>
            <i/><span className="rmGlyph" style={colors.get(peer.id)}><Computer size={14}/></span><span>{name}</span>
            {msg ? (!canPair(peer) && (peer.capable || !peer.online || !renderUpdate) && msg.trim() && <small>{msg}</small>) : <small>{peer.local ? text('本机','Local') : ''}</small>}
          </button>
          {connect(peer)}{updates(peer)}
          {ready && g.workspaces?.length>0 && <button data-desk-new={peer.id} className="rmPlus"
            aria-label={text('新会话 · ','New chat · ')+name} title={text('新会话 · ','New chat · ')+name}
            onClick={()=>{
              if(g.workspaces.length===1) {newChat(g.workspaces[0]);return;}
              fold({...folded,[peer.id]:false});setCreating(creating===peer.id?'':peer.id);
            }}>＋</button>}
        </div>
        {expanded && <div className="rmChildren">
          {creating===peer.id && ready && <select aria-label={text('选择工作区','Choose workspace')} value=""
            onChange={e=>{const w=g.workspaces.find(w=>w.id===e.target.value);if(w)newChat(w);}}>
            <option value="">{text('选择工作区','Choose workspace')}</option>
            {g.workspaces.map(w=><option key={w.id} value={w.id}>{w.name || w.id}</option>)}
          </select>}
          {msg && <p>{g.error==='DENIED' && !g.peer.mutual?hint:msg}</p>}
          {g.error && peer.online && peer.capable && <button className="rmMore" onClick={()=>index.refresh()}>{text('重新检查','Check again')}</button>}
          {ready && !g.rows?.length && <p>{g.loading?text('读取中…','Loading…'):text('暂无会话','No sessions')}</p>}
          {ready && g.rows?.slice(0,count).map(r=>rowButton(r,false))}
          {ready && (g.rows.length>count ? <button className="rmMore" onClick={()=>setDepth({...depth,[peer.id]:count+50})}>
            {text('显示更多','Show more')}</button> : more(g))}
        </div>}
      </section>;
    })}
  </div>,area)}</>;
}

const css=`
/* Search temporarily restores native results. No host nodes are moved. */
[data-sidebar-workspace-header]:not(:has(input[tabindex="0"])) ~ [data-sidebar-list-area]:has(> [data-relay-index]) > :not([data-relay-index]) {display:none!important}
[data-sidebar-workspace-header]:has(input[tabindex="0"]) ~ [data-sidebar-list-area] > [data-relay-index]{display:none}
[data-relay-index]{--ink:var(--dsw-alias-label-primary,#26292d);--muted:var(--dsw-alias-label-secondary,#727781);--hover:var(--dsw-alias-interactive-bg-hover,#8881);--accent:var(--dsw-alias-brand-primary,#4277d5);color:var(--ink);font:inherit;font-size:13px;min-width:0;padding:1px 0 6px}
[data-relay-index] *{box-sizing:border-box;min-width:0}
[data-relay-index] button{background:transparent;color:inherit;border:none;cursor:pointer;display:flex;align-items:center;gap:6px;white-space:nowrap;min-height:29px;font:inherit;text-align:left;padding:4px 7px;border-radius:7px}
[data-relay-index] button:hover{background:var(--hover)}
[data-relay-index] button:disabled{opacity:.5;cursor:default}
[data-relay-index] .rmModes,.rmModes>div,.rmHeading{display:flex;align-items:center;gap:3px}
[data-relay-index] .rmModes{justify-content:space-between;padding:0 3px 5px 5px}
[data-relay-index] .rmModes>div{background:var(--hover);padding:2px;border-radius:8px}
[data-relay-index] .rmModes button{color:var(--muted);font-size:12px;min-height:24px;padding:2px 8px}
[data-relay-index] .rmModes button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 1px 3px #0001;color:var(--ink)}
[data-relay-index] .rmHeading{margin-top:4px}
[data-relay-index] .rmFold{flex:1;font-weight:500}
[data-relay-index] span,[data-relay-index] small{overflow:hidden;text-overflow:ellipsis}
[data-relay-index] small{font-size:11px;color:var(--muted);margin-left:auto;flex:none;max-width:42%;text-overflow:ellipsis}
[data-relay-index] svg{flex:none;color:var(--muted)}
[data-relay-index] .rmFold i{flex:none;width:5px;height:5px;transform:rotate(-45deg);border:solid var(--muted);border-width:0 1px 1px 0;margin:0 4px 0 2px}
[data-relay-index] .rmFold[aria-expanded=true] i{transform:rotate(45deg)}
[data-relay-index] .rmConnect{font-size:12px;padding:2px 5px;color:var(--accent);flex:none}
[data-relay-index] .rmPlus{color:var(--muted);font-size:16px;padding:1px 6px}
[data-relay-index] .rmChildren{border-left:1px solid var(--dsw-alias-border-l2,#8883);margin-left:13px;padding-left:8px}
[data-relay-index] .rmRow{width:100%;padding:6px 8px}
[data-relay-index] .rmRow[aria-pressed=true]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmDevice{display:grid;place-items:center;margin-left:auto;flex:0 0 18px;height:18px}
[data-relay-index] .rmGlyph{display:flex;flex:none}
[data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-light);stroke-width:1.9}
body[data-ds-dark-theme] [data-relay-index] :is(.rmDevice,.rmGlyph)>svg{color:var(--rm-dark)}
[data-relay-index] div.rmRow{display:flex;align-items:center;padding:0;border-radius:8px}
[data-relay-index] div.rmRow[data-selected]{background:var(--hover);color:var(--accent)}
[data-relay-index] .rmOpen{flex:1;min-height:44px;padding:7px 4px 7px 8px;overflow:hidden}
[data-relay-index] button.rmDevice{flex-basis:44px;height:44px;padding:0}
[data-relay-index] button.rmDevice[aria-expanded=true]{background:var(--hover)}
[data-relay-index] button.rmDevice svg{width:18px;height:18px}
[data-relay-index] select{background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;font:inherit;border:1px solid var(--dsw-alias-border-l2,#aaa);border-radius:6px;padding:4px;width:100%}
@media(pointer:coarse){
 [data-relay-index]{font-size:14px;padding-bottom:env(safe-area-inset-bottom,0px)}
 [data-relay-index] button,[data-relay-index] .rmModes button,[data-relay-index] .rmHeading button{min-height:44px;touch-action:manipulation}
 [data-relay-index] .rmModes{gap:2px;padding:0 0 5px;flex-wrap:wrap}
 [data-relay-index] .rmModes button{font-size:13px;padding:4px 7px;min-width:44px;justify-content:center}
 [data-relay-index] .rmModes>div{padding:0}
 [data-relay-index] .rmHeading{gap:0}
 [data-relay-index] .rmHeading :is(.rmPlus,.rmAsk){min-width:44px;justify-content:center}
 [data-relay-index] select{font-size:16px;min-height:44px}
 [data-relay-index] .rmFold{padding-inline:4px}
 [data-relay-index] .rmFold>span:last-of-type{white-space:normal;overflow-wrap:anywhere}
}
[data-rm-tooltip]{position:fixed;z-index:1601;pointer-events:none;box-sizing:border-box;width:max-content;max-width:min(320px,100vw - 16px);overflow-wrap:anywhere;padding:3px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-tooltip-bg,#26292d);color:var(--dsw-alias-tooltip-label,#fff);font-size:13px;line-height:20px}
[data-relay-index] p,[data-relay-index] .rmMore,[data-relay-index] [role=alert]{font:inherit;font-size:12px;color:var(--muted);padding:4px 8px;margin:0}
`;
