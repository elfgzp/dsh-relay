// The parent owns tab selection. Only the target DSH owns its Session,
// composer, model, commands and plugin state. Never forward calls from a frame.
const validId = x => typeof x === 'string' && !!x.trim() && x.length <= 256 && !/[\0-\x1f]/.test(x);
const frameCss = `
html[inert] body {visibility:hidden!important}
/* Span the left and center tracks without disturbing the native right panel. */
html :has(> [data-rightbar-col]) > :has(+ [data-rightbar-col]) {grid-column:1/3!important}
html :has(> [data-rightbar-col]) {--dsh-frame-leading-clearance:0px!important}
html :has(> [data-rightbar-col]) > :is(:first-child,[data-sidebar-mask]+*,[data-shell-leading],[data-side="sidebar"]),
html [data-mobile-nav-fab-mode="open-drawer"],html [data-sidebar-toggle] {display:none!important}
`;

export function installNativeChild(ctx,call) {
  if (typeof window==='undefined' || window.parent===window ||
      window.location?.hash!=='#dsh-relay-native=1') return false;
  const {parent,document:doc,location:{origin}} = window;
  try {
    // A URL fragment is not permission to communicate across origins.
    if (!origin || origin==='null' || parent.location.origin!==origin) return false;
  } catch { return false; }
  doc.documentElement.inert=true;
  ctx.inject(['sessions','workspaces','uiSession'], scope=>{
    scope.effect(()=>mount(scope,call,parent,origin,doc), 'dsh-relay: native conversation');
  });
  return true;
}

function mount(ctx,call,parent,origin,doc) {
  const {sessions,workspaces,uiWorkspace,uiSession,layout}=ctx;
  const current=uiSession.adapter.current;
  const style=doc.createElement('style');
  style.textContent=frameCss;
  doc.head.append(style);
  let device, request, selected, stopped=false, navigating=false, opened=false, lastTitle;
  const cleanups=[];
  const observer=new window.MutationObserver(check);
  let switching, intentUntil=0, startupRetry, retries=0;
  function intent(){ if(opened)intentUntil=Date.now()+8000; }
  const timeout=window.setTimeout(()=>fail('TIMEOUT'),25000);
  const post=data=>parent.postMessage(data,origin);
  const matches=d=>d?.self===device.target && d.instance===device.instance;
  function stop() {
    if(stopped)return;
    stopped=true;
    doc.documentElement.inert=true;
    window.clearTimeout(timeout);
    window.clearTimeout(switching);
    window.clearTimeout(startupRetry);
    window.removeEventListener('click',intent,true);
    window.removeEventListener('keydown',intent,true);
    window.removeEventListener('message',receive);
    observer.disconnect();
    for(const dispose of cleanups) dispose();
    style.remove();
  }
  function fail(code) {
    if(stopped)return;
    stop();
    post({type:'relay-native-error',code,nonce:request?.nonce || ''});
  }
  function receive(event) {
    const data=event.data;
    if(!device || request || event.source!==parent || event.origin!==origin ||
       data?.type!=='relay-native-open' || !validId(data.nonce))return;
    request=data;
    if(data.target!==device.target || data.instance!==device.instance)return fail('OFFLINE');
    if(!validId(data.workspaceId) || (data.sessionId!==undefined && !validId(data.sessionId)))return fail('INVALID');
    check();
  }

  // DSH restores the last conversation during startup. Never show that
  // selection while waiting for this page's own navigation and React commit.
  function check() {
    if(stopped || !request)return;

    const list=sessions.list.getSnapshot();
    const catalog=workspaces.list.getSnapshot();
    if(list.phase!=='ready' || catalog.phase!=='ready')return;
    const ws=catalog.items.find(w=>w.workspaceId===request.workspaceId);
    if(!ws)return fail('WORKSPACE_NOT_FOUND');
    // A native action (for example Branch) can select the new session before
    // both stores and the new React composer have committed. Keep that
    // transition inert and only follow a verified member of this workspace.
    const next=current.getSnapshot().key;
    if(opened && next!==selected) {
      doc.documentElement.inert=true;
      const known=validId(next) && ws.sessionIds.includes(next) && Object.hasOwn(list.byId,next)
        && !catalog.archivedSessionIds.includes(next);
      if(!switching && Date.now()>intentUntil)return fail('SESSION_NOT_FOUND');
      if(!switching) {
        switching=window.setTimeout(()=>fail('SESSION_NOT_FOUND'),8000);
        observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-composer-session']});
      }
      const card=doc.querySelector('[data-composer-card][data-composer-session]');
      if(!known || card?.getAttribute('data-composer-session')!==next)return;
      const previous=selected;
      selected=next;
      lastTitle=list.byId[next].title;
      post({type:'relay-native-navigated',...device,workspaceId:request.workspaceId,
        nonce:request.nonce,previous,sessionId:selected,title:lastTitle?.slice(0,200)});
    }
    if (switching) {
      window.clearTimeout(switching);
      switching=null;
      observer.disconnect();
      doc.documentElement.inert=false;
      return;
    }
    const id=selected ?? request.sessionId;
    if(id && (!ws.sessionIds.includes(id) || !Object.hasOwn(list.byId,id) || catalog.archivedSessionIds.includes(id))) {
      // A new blank can precede both of its list updates.
      if(request.sessionId || opened || catalog.archivedSessionIds.includes(id))fail('SESSION_NOT_FOUND');
      return;
    }
    const title=selected && list.byId[selected]?.title;
    if (opened && typeof title==='string' && title && title!==lastTitle) {
      lastTitle=title;
      post({type:'relay-native-title',...device,workspaceId:request.workspaceId,sessionId:selected,nonce:request.nonce,title:title.slice(0,200)});
    }
    if(!navigating) {
      navigating=true;
      void navigate().catch(()=>fail('HOST_UNAVAILABLE'));
      return;
    }
    if(!selected || opened)return;
    const card=doc.querySelector('[data-composer-card][data-composer-session]');
    if(current.getSnapshot().key!==selected || layout.panelInfo.getSnapshot().activePanelId!==null ||
        card?.getAttribute('data-composer-session')!==selected) {
      // DSH and workspace extensions may finish restoring the last selection
      // after openSession. Re-select only this already validated id while the
      // frame is still inert. Never create a second blank or replay a prompt.
      if(!startupRetry && retries<4) {
        startupRetry=window.setTimeout(async()=>{
          if(stopped || opened)return;
          try {
            const actual=await call({op:'devices'});
            if(stopped || opened)return;
            if(!matches(actual))return fail('OFFLINE');
            check();
            if(stopped || opened)return;
            const ws=workspaces.list.getSnapshot();
            const rows=sessions.list.getSnapshot();
            if(rows.phase==='ready' && ws.phase==='ready' &&
              Object.hasOwn(rows.byId,selected) && !ws.archivedSessionIds.includes(selected) &&
              ws.items.some(w=>w.workspaceId===request.workspaceId && w.sessionIds.includes(selected))) {
              uiWorkspace.openSession(selected);
            }
            startupRetry=null;
            check();
          } catch { fail('HOST_UNAVAILABLE'); }
        },[450,1200,2400,4500][retries++]);
      }
      return;
    }
    opened=true;
    window.clearTimeout(startupRetry);
    window.clearTimeout(timeout);
    observer.disconnect();
    doc.documentElement.inert=false;
    post({type:'relay-native-opened',...device,workspaceId:request.workspaceId,
      sessionId:selected,nonce:request.nonce});
  }

  async function navigate() {
    let id=request.sessionId;
    if(id) uiWorkspace.openSession(id);
    else await uiWorkspace.openWorkspace(request.workspaceId,blank=>{id=blank});
    // A superseded openWorkspace resolves without invoking its callback.
    if(stopped)return;
    if(!validId(id))return fail('SESSION_NOT_FOUND');
    const actual=await call({op:'devices'});
    if(stopped)return;
    if(!matches(actual))return fail('OFFLINE');
    selected=id;
    observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-composer-session']});
    check();
  }

  for(const store of [sessions.list,workspaces.list,current,layout.panelInfo])cleanups.push(store.subscribe(check));
  window.addEventListener('click',intent,true);
  window.addEventListener('keydown',intent,true);
  window.addEventListener('message',receive);
  void call({op:'devices'}).then(({self,instance})=>{
    if(stopped)return;
    if(!validId(self) || !validId(instance))return fail('OFFLINE');
    device={target:self,instance};
    post({type:'relay-native-ready',...device});
  }).catch(()=>fail('HOST_UNAVAILABLE'));
  return stop;
}
