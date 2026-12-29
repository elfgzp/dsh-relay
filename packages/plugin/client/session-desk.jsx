import * as React from 'react';
import {deviceColors} from './device-colors.js';

const failure = e => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : 'UNAVAILABLE';
const blocked = code => ['DENIED', 'OFFLINE', 'UNAVAILABLE', 'NOT_FOUND', 'HOST_UNAVAILABLE', 'SESSION_NOT_FOUND', 'WORKSPACE_NOT_FOUND'].includes(code);
const address = ({ target, instance, workspaceId }) => ({ target, instance, workspaceId });
const sameDevice = (a, b) => a.target === b.target && a.instance === b.instance;
const sameWorkspace = (a, b) => sameDevice(a, b) && a.workspaceId === b.workspaceId;
function requestId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

// Each pane owns its route, draft and outstanding write. The sidebar selection never
// decides where an open pane sends a message. Only a separate route bookmark is persisted.
export function createSessionDesk(call) {
  const listeners = new Set();
  const emptyPages = () => ({ sessions: [], cursors: new Set(), next: null, loadingMore: false, refreshing: false, moreError: null });
  let state = { devices: null, panes: [], ...emptyPages(), workspaces: [], visible: [], selection: null };
  let active = false, clock = 0, sequence = 0, scan = 0, selection = 0, listing = 0;
  const reads = new Map();
  const writes = new Map();
  const update = fields => {
    state = { ...state, ...fields };
    listeners.forEach(fn => fn());
  };
  const pane = key => state.panes.find(p => p.key === key);
  const patch = (key, fields) => update({ panes: state.panes.map(p => p.key === key ? { ...p, ...fields } : p) });
  const peer = id => state.devices?.peers.find(d => d.id === id);
  function unavailable(route) {
    const d = peer(route.target);
    if (!d?.online || !d.instance || d.instance !== route.instance) return 'OFFLINE';
    if (!d.capable || (route.native && !route.local && !d.native)) return 'UNAVAILABLE';
    if (!d.local && (d.mutual === false || (d.pairing && !d.mutual))) return 'DENIED';
    return null;
  }
  const enabled = route => active && !state.problem && !unavailable(route);

  // Invalidate any reads started before revocation, including reads in a second pane.
  function lock(route, reason) {
    if (reason === 'SESSION_NOT_FOUND' && route.key) {
      reads.delete(route.key);
      writes.delete(route.key);
      patch(route.key, { title: '', messages: [], blocked: reason, busy: false, loading: false });
      if (state.selection && sameWorkspace(route, state.selection)) {
        update({ sessions: state.sessions.filter(row => row.id !== route.sessionId) });
      }
      return;
    }
    const fields = {};
    if (state.selection && sameDevice(state.selection, route)) {
      selection++; listing++;
      Object.assign(fields, { ...emptyPages(), workspaces: [], loading: false, error: reason });
    }
    fields.panes = state.panes.map(p => {
      if (!sameDevice(p, route)) return p;
      reads.delete(p.key);
      return { ...p, title: '', workspace: '', messages: [], busy: false, loading: false, blocked: reason };
    });
    update(fields);
  }
  async function sync() {
    if (!active) return;
    const ticket = ++scan;
    try {
      const devices = await call({ op: 'devices' });
      if (ticket !== scan || !active) return;
      const previous = state.devices;
      if (previous && (previous.self !== devices.self || previous.instance !== devices.instance)) {
        // Do not rebind open drafts to another connection.
        reads.clear(); writes.clear();
        selection++; listing++;
        const panes = previous.self === devices.self ? state.panes.map(p => ({
          ...p, title: '', workspace: '', messages: [], blocked: 'OFFLINE', retired: true, pending: false, busy: false, loading: false,
        })) : [];
        update({ devices, problem: null, panes, visible: panes.length ? state.visible : [], selection: null, loading: false,
          ...emptyPages(), workspaces: [], error: 'OFFLINE' });
        return;
      }
      update({ devices, problem: null });
      for (const route of [state.selection, ...state.panes]) {
        if (route && !enabled(route)) lock(route, unavailable(route));
      }
    } catch (e) {
      if (ticket !== scan || !active) return;
      update({ problem: failure(e) });
      for (const route of [state.selection, ...state.panes]) if (route) lock(route, failure(e));
    }
  }
  async function list(workspaceId, background = false, after = null) {
    const current = state.selection;
    if (!current || !enabled(current) || !state.workspaces.some(w => w.id === workspaceId)) return;
    if (background && (state.loading || state.loadingMore || state.refreshing || current.workspaceId !== workspaceId)) return;
    if (after && (state.loadingMore || state.loading || state.next !== after || current.workspaceId !== workspaceId)) return;
    const ticket = ++listing;
    const route = { ...current, workspaceId };
    if (after) update({ loadingMore: true, refreshing: false, moreError: null });
    else if (background) update({ refreshing: true });
    else update({ ...emptyPages(), selection: route, loading: true, error: null });
    try {
      const result = await call({ op: 'list', ...route, page: true, ...(after ? { after } : {}) });
      if (ticket !== listing || !enabled(route)) return;
      const page = Array.isArray(result) ? { items: result, next: null } : result;
      const rows = page.items.filter(s => s.workspaceId === workspaceId);
      // Poll just the head. Retain the tail and its cursor after an explicit page load.
      const keepTail = background && state.cursors.size > 0;
      const all = after ? [...state.sessions, ...rows] : keepTail ? [...rows, ...state.sessions] : rows;
      const unique = new Map();
      for (const item of all) if (!unique.has(item.id)) unique.set(item.id, item);
      const cursors = new Set(state.cursors);
      if (after) cursors.add(after);
      const next = keepTail ? state.next : page.next;
      update({ loading: false, refreshing: false, loadingMore: false, error: null, moreError: null,
        sessions: [...unique.values()], cursors,
        next: typeof next === 'string' && next && !cursors.has(next) ? next : null });
    } catch (e) {
      if (ticket !== listing || !active) return;
      if (blocked(failure(e))) lock(route, failure(e));
      else if (after || background) update({ loadingMore: false, refreshing: false, moreError: failure(e) });
      else update({ loading: false, error: failure(e) });
    }
  }
  function more() {
    if (state.next && state.selection) return list(state.selection.workspaceId, false, state.next);
  }
  async function select(id, preferred) {
    const d = peer(id);
    const route = { target: id, instance: d?.instance };
    const ticket = ++selection;
    listing++;
    update({ selection: route, ...emptyPages(), workspaces: [], loading: false, error: null });
    if (!enabled(route)) return lock(route, unavailable(route));
    update({ loading: true });
    try {
      const { workspaces, all } = await call({ op: 'catalog', ...route });
      if (ticket !== selection || !enabled(route)) return;
      const first = workspaces.find(w => w.id === preferred) ?? workspaces[0];
      if (!first) return lock(route, all === true ? 'WORKSPACE_NOT_FOUND' : 'DENIED');
      update({ workspaces });
      await list(first.id);
      if (ticket !== selection || state.error || !enabled(route)) return;
      for (const p of state.panes) {
        const w = workspaces.find(w => w.id === p.workspaceId);
        if (!state.preview && !p.retired && state.visible.includes(p.key) && sameDevice(p, route) && w && p.blocked && p.blocked !== 'SESSION_NOT_FOUND') {
          patch(p.key, { blocked: null, error: null, workspace: w.name });
          void refresh(p.key);
        }
      }
    } catch (e) {
      if (ticket === selection && active) lock(route, failure(e));
    }
  }
  async function verifyNative() {
    const ticket=clock;
    const hosts=new Map(state.panes.filter(p=>p.native && !p.local && !p.blocked && enabled(p)).map(p=>[p.target,p]));
    await Promise.all([...hosts.values()].map(async p=>{
      try { await call({op:'catalog',target:p.target,instance:p.instance}); }
      catch(e) { if(ticket===clock && active && blocked(failure(e)))lock(p,failure(e)); }
    }));
  }
  async function refresh(key) {
    const p = pane(key);
    if (p?.native || !p?.sessionId || p.blocked || p.pending || !enabled(p) || reads.has(key)) return;
    const ticket = ++sequence;
    reads.set(key, ticket);
    try {
      const result = await call({ op: 'read', ...address(p), sessionId: p.sessionId });
      if (reads.get(key) !== ticket || !enabled(p)) return;
      if (result.id !== p.sessionId || result.workspaceId !== p.workspaceId) return lock(p, 'DENIED');
      patch(key, { title: result.title, messages: result.messages, truncated: !!result.truncated, busy: !!result.busy, loading: false, readError: null });
    } catch (e) {
      if (reads.get(key) !== ticket || !active) return;
      if (blocked(failure(e))) lock(p, failure(e));
      else patch(key, { readError: failure(e), loading: false });
    } finally {
      if (reads.get(key) === ticket) reads.delete(key);
    }
  }
  function focus(key) {
    const visible = state.visible.includes(key) ? state.visible : [...state.visible.slice(0, 1), key];
    const panes = state.panes.map(p => {
      if (p.native || visible.includes(p.key) || p.blocked) return p;
      reads.delete(p.key);
      return { ...p, messages: [], title: '', workspace: '', busy: false, blocked: 'HIDDEN' };
    });
    update({ panes, visible, focused: key });
    return resume(key);
  }
  async function show(row, indexed = false) {
    const route = state.selection;
    if (!route || !enabled(route) || state.error || state.loading || !route.workspaceId) return;
    if (row && ((!indexed && !state.sessions.some(r => r.id === row.id)) || row.workspaceId !== route.workspaceId)) return;
    const found = state.panes.find(p => !p.retired && sameWorkspace(p, route) && p.sessionId === row?.id);
    if (found) return focus(found.key);
    const key = String(++sequence);
    const machine=peer(route.target);
    const native=!!(machine.native || machine.local);
    // Each live frame owns an independent DSH runtime and may have unsent
    // drafts, uploads or plugin dialogs. Never evict one behind the user.
    if (native && state.panes.filter(p=>p.native && !p.retired).length>=6) {
      update({atLimit:true});
      return;
    }
    const item = { ...route, key, native, local:!!machine.local, title: row?.title, sessionId: row?.id, loading: !!row && !native,
      name: peer(route.target).name, workspace: state.workspaces.find(w => w.id === route.workspaceId)?.name,
      messages: [], draft: '' };
    update({ panes: [...state.panes, item] });
    return focus(key);
  }
  function close(key) {
    if (pane(key)?.pending) return;
    reads.delete(key); writes.delete(key);
    const panes = state.panes.filter(p => p.key !== key);
    const visible = state.visible.filter(k => k !== key);
    if (!visible.length && panes.length) visible.push(panes[0].key);
    update({ panes, visible, atLimit:false, focused: visible[0] });
    for (const k of visible) void resume(k);
  }
  function draft(key, text) {
    const p = pane(key);
    if (!p || p.native || p.pending || p.draft === text) return;
    if (writes.get(key)?.op !== 'cancel') writes.delete(key);
    patch(key, { draft: text, error: null });
  }
  async function submit(key, kind = 'send') {
    const p = pane(key);
    if (!p || p.native || !state.visible.includes(key) || p.blocked || p.pending || p.loading || !enabled(p)) return;
    const op = kind === 'cancel' ? 'cancel' : p.sessionId ? 'send' : 'create';
    if (op === 'cancel' ? !p.busy : p.busy || !p.draft.trim()) return;
    if (op !== 'cancel' && new TextEncoder().encode(p.draft).length > 12 * 1024) {
      return patch(key, { error: 'TOO_LARGE' });
    }
    let req = writes.get(key);
    if (req?.op !== op) {
      req = { op, ...address(p), requestId: requestId() };
      if (p.sessionId) req.sessionId = p.sessionId;
      if (op !== 'cancel') req.text = p.draft;
      writes.set(key, req);
    }
    reads.delete(key);
    patch(key, { pending: true, error: null });
    try {
      const value = await call(req);
      if (!pane(key) || pane(key).retired) return;
      writes.delete(key);
      const fields = { pending: false, draft: op === 'cancel' ? p.draft : '' };
      if (op === 'create') {
        if (!value?.id || value.workspaceId !== p.workspaceId) {
          patch(key, { pending: false });
          return lock(p, 'DENIED');
        }
        fields.sessionId = value.id;
      }
      patch(key, fields);
      if (pane(key).blocked || !enabled(p)) return;
      await refresh(key);
      if (op === 'create' && state.selection && sameWorkspace(p, state.selection)) void list(p.workspaceId, true);
    } catch (e) {
      if (!pane(key) || pane(key).retired) return;
      patch(key, { pending: false, error: failure(e) });
      if (blocked(failure(e))) lock(p, failure(e));
    }
  }
  async function resume(key) {
    const p = pane(key);
    if (!p || !enabled(p) || p.blocked !== 'HIDDEN') return refresh(key);
    const ticket = clock;
    try {
      const { workspaces } = await call({ op: 'catalog', target: p.target, instance: p.instance });
      if (clock !== ticket || !enabled(p) || pane(key)?.blocked !== 'HIDDEN') return;
      const w = workspaces.find(entry => entry.id === p.workspaceId);
      if (!w) return lock(p, 'DENIED');
      patch(key, { workspace: w.name, blocked: null, loading: !!p.sessionId });
      await refresh(key);
    } catch (e) {
      if (clock === ticket && active) lock(p, failure(e));
    }
  }
  async function restore(position, ticket) {
    const original = selection;
    const current = () => ticket === clock && original === selection && active && !state.preferences && !state.panes.length &&
      position.self === state.devices?.self && position.instance === state.devices.instance;
    if (!current() || !Array.isArray(position.entries)) return;
    const verified = await Promise.all(position.entries.slice(0, 2).map(async item => {
      if (!item?.sessionId || !item.workspaceId || !enabled(item)) return null;
      try {
        const { target, instance, workspaceId, sessionId } = item;
        const { workspaces } = await call({ op:'catalog', target, instance });
        const workspace = workspaces.find(w => w.id === workspaceId);
        if (!workspace || !current() || !enabled(item)) return null;
        const view = await call({ op:'read', target, instance, workspaceId, sessionId });
        if (!current() || !enabled(item) || view.id !== sessionId || view.workspaceId !== workspaceId) return null;
        return { target, instance, workspaceId, sessionId, key:String(++sequence), draft:'',
          native:!!(peer(target).native || peer(target).local),local:!!peer(target).local,
          title:view.title, messages:view.messages, busy:!!view.busy, truncated:!!view.truncated,
          workspace:workspace.name, name:peer(target).name };
      } catch { return null; }
    }));
    if (!current()) return;
    const panes = verified.filter(p => p && enabled(p));
    if (!panes.length) return;
    const focused = panes.includes(verified[position.focus]) ? verified[position.focus] : panes[0];
    update({ panes, visible:panes.map(p => p.key), focused:focused.key });
  }
  async function open(target, { preview = false, preferences = false, entry = null, resume:position = null } = {}) {
    active = true;
    update({ inView: true, preview, preferences });
    const ticket = ++clock;
    await sync();
    if (ticket !== clock || !active || state.problem || preferences) return;
    if (position && !target && !entry && !preview && !state.panes.length) {
      return restore(position, ticket);
    }
    // The native picker names a destination. Never leave an unrelated
    // composer as the active input when that destination has no open tab.
    if (target) {
      const match = state.panes.find(p => !p.retired && p.target === target && p.instance === peer(target)?.instance);
      const visible = match ? (state.visible.includes(match.key) ? state.visible : [match.key]) : [];
      update({ visible, focused: match?.key });
    }
    if (entry) {
      const route = {target:entry.peer.id, instance:entry.peer.instance, workspaceId:entry.workspaceId};
      // The index may contain a later page. Do not substitute the first row
      // or follow a reconnect to a different instance. Host rechecks membership.
      if (!enabled(route)) return lock(route, unavailable(route));
      await select(route.target,route.workspaceId);
      if (ticket !== clock || !active || state.error || !enabled(route)) return;
      if (!state.selection || !sameWorkspace(route,state.selection)) return lock(route,'DENIED');
      const row = entry.id ? { id:entry.id, workspaceId:route.workspaceId, title:entry.title } : undefined;
      await show(row, true);
      if (ticket === clock && active) await Promise.all(state.visible.map(resume));
      return;
    }
    const selected = state.selection;
    if (target || selected) await select(target || selected.target, selected?.workspaceId);
    if (!preview && ticket === clock && active) await Promise.all(state.visible.map(resume));
  }
  function hide() {
    active = false;
    clock++; scan++; selection++; listing++;
    reads.clear();
    update({ inView: false, preview: false, preferences: false, ...emptyPages(), workspaces: [], panes: state.panes.map(p => ({
      ...p, title: '', workspace: '', messages: [], busy: false, blocked: p.blocked || 'HIDDEN', loading: false,
    })) });
  }
  return { get: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    verifyNative,
    nativeOpened(key,data) {
      const p=pane(key);
      if (!p?.native || p.blocked || !enabled(p) || !sameWorkspace(p,data) ||
          typeof data.sessionId!=='string' || !data.sessionId || data.sessionId.length>256 ||
          (p.sessionId && p.sessionId!==data.sessionId &&
            !(data.type==='relay-native-navigated' && data.previous===p.sessionId))) return false;
      patch(key,{sessionId:data.sessionId,loading:false,
        ...(typeof data.title==='string' && data.title.trim() ? {title:data.title.slice(0,200)} : {})});
      return true;
    },
    markFocused(key) { if (state.focused !== key && state.visible.includes(key)) update({focused:key}); },
    sidebar: wide => update({ sidebar: wide }), preferences: preferences => update({ preferences }),
    open, hide, select, list, more, show, focus, close, draft, submit, refresh, sync };
}

export function machineGroups(peers) {
  const groups = { local: [], online: [], upgrade: [], offline: [] };
  for (const p of peers) {
    const kind = p.local ? 'local' : !p.online ? 'offline' : p.capable ? 'online' : 'upgrade';
    groups[kind].push(p);
  }
  return Object.entries(groups).filter(([, rows]) => rows.length).map(([kind, peers]) => ({ kind, peers }));
}

const translate = t => t?.('localeTag') === 'en' ? (_, en) => en : zh => zh;
function errorRenderer(text) {
  const errors = {
    DENIED: text('尚未连接，请在设备管理中输入设备码。', 'Enter the device code under Device management to connect.'),
    OFFLINE: text('连接已变化，请重新选择设备。', 'Connection changed. Select the device again.'),
    UNAVAILABLE: text('服务不可用，请确认中继和两端插件都支持多端会话。', 'Check that the relay and both plugins support device sessions.'),
    TIMEOUT: text('请求超时，请先核对结果再重试。', 'Timed out. Check the result before retrying.'),
    TOO_LARGE: text('会话数据过大，请前往目标机查看记录并核对结果。', 'Response too large. Check the original chat on the host.'),
    MESSAGE_TOO_LARGE: text('消息过长，请核对会话后拆分发送。每条上限 12 KiB。', 'Check the chat and split long messages into parts under 12 KiB.'),
    REQUEST_CONFLICT: text('请求冲突，请先核对会话，避免重复发送。', 'Request conflict. Check the chat to avoid sending twice.'),
    HOST_ERROR: text('目标设备处理失败，请先核对会话再重试。', 'Host error. Check the chat before retrying.'),
    SESSION_NOT_FOUND: text('会话不可用，请从列表重新选择。', 'Session unavailable. Select it from the list again.'),
    WORKSPACE_NOT_FOUND: text('工作区不可用，请重新选择。', 'Workspace unavailable. Select another workspace.'),
    HOST_UNAVAILABLE: text('目标设备暂时无法处理会话。', 'Session service unavailable on this device.'),
    HOST_TIMEOUT: text('目标设备响应超时，请先核对会话。', 'Host timed out. Check the chat before retrying.'),
    HIDDEN: text('正在核对访问权限…', 'Checking access…'),
    BUSY: text('会话正在运行，请稍后重试。', 'This session is busy. Try again shortly.'),
  };
  const error = code => code ? <div className="rdError" role="alert">{errors[code] || text('操作未完成，请重试。', 'Request failed. Please retry.')}</div> : null;
  return error;
}

export function Computer({ size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="4" width="19" height="13.5" rx="2.2"/><path d="M12 17.5V21M8 21h8"/>
  </svg>;
}

function DeviceTree({desk,state,text,onShow,colors}) {
  const route = state.selection;
  const peers = state.devices?.peers || [];
  const active = peers.find(p => p.id === route?.target);
  const error = errorRenderer(text);
  const [folded, fold] = React.useState({offline:true});
  const [collapsed, collapse] = React.useState(null);
  const names = { local:text('本机','Here'), online:text('在线设备','Online'),
    upgrade:text('需升级','Update required'), offline:text('离线','Offline') };
  const show = row => { desk.preferences(false); void desk.show(row); onShow?.(); };
  return <nav className="rdTree" data-dsh-session-tree="" aria-label={text('按机器分组','By device')}>
    {!peers.length && <p>{state.devices ? text('暂无设备','No devices') : text('连接中…','Connecting…')}</p>}
    {machineGroups(peers).map(({kind, peers:rows}) => <div className="rdCluster" data-device-group={kind} key={kind}>
      <button className="rdCategory" aria-expanded={!folded[kind]}
        onClick={()=>fold({...folded,[kind]:!folded[kind]})}>
        <i className="rdCaret"/>{names[kind]}<span>{rows.length}</span>
      </button>
      {!folded[kind] && rows.map(peer=>{
        const expanded = peer === active && collapsed !== peer.id && peer.capable && peer.online;
        const opened = state.panes.filter(p=>p.target===peer.id && state.visible.includes(p.key) && !p.blocked);
        return <div key={peer.id} className="rdMachine">
          <button type="button" data-desk-device={peer.id} className="rdItem rdDevice" title={peer.id}
            disabled={!!state.problem || !peer.online || !peer.capable}
            aria-expanded={expanded} aria-pressed={expanded}
            onClick={()=>{
              if (state.preferences) desk.preferences(false);
              else if (expanded) { collapse(peer.id); return; }
              collapse(null); void desk.select(peer.id);
            }}>
            <span className="rdGlyph" style={colors.get(peer.id)}><Computer size={15}/></span><span>{peer.name || peer.id}</span>
            <i className="rdDot"/>
          </button>
          {!expanded && opened.map(p=><button key={p.key} className="rdItem rdShortcut"
            onClick={()=>{desk.preferences(false);onShow?.();void desk.focus(p.key);}}>
            <span>{p.title || text('新会话','New session')}</span>
          </button>)}
          {expanded && route && !state.preferences && <div className="rdGroup">
            <div className="rdLabel">{text('工作区', 'Workspace')}</div>
            {state.workspaces.length > 0 && <select aria-label={text('工作区', 'Workspace')} value={route.workspaceId || ''}
              onChange={event => desk.list(event.target.value)}>
              {state.workspaces.map(w => <option key={w.id} value={w.id}>{w.name || w.id}</option>)}
            </select>}
            {error(state.error)}
            {state.error && active?.capable && active.online && <button onClick={() => desk.select(active.id)}>{text('重新检查', 'Check again')}</button>}
            {!state.error && route.workspaceId && <button className="rdNew" data-desk-new="" disabled={state.loading} onClick={() => show()}>
              ＋ {text('新建会话', 'New session')}</button>}
            <div className="rdList">
              {state.loading && <p>{text('加载中…', 'Loading…')}</p>}
              {state.sessions.map(row => <button className="rdItem" key={row.id} data-desk-session={row.id} title={row.title}
                aria-pressed={state.panes.some(p => state.visible.includes(p.key) && p.sessionId === row.id && sameWorkspace(p, route))}
                onClick={() => show(row)}><span>{row.title || text('未命名会话', 'Untitled')}</span></button>)}
              {error(state.moreError)}
              {state.next && <button data-desk-more="" className="rdItem" disabled={state.loadingMore} onClick={() => desk.more()}>
                {state.loadingMore ? text('加载中…', 'Loading…') : text('加载更多', 'Load more')}</button>}
            </div>
          </div>}
        </div>;
      })}
    </div>)}
  </nav>;
}

export function SessionDesk({ desk, t, request, onClose, policy }) {
  const text = translate(t);
  const state = React.useSyncExternalStore(desk.subscribe, desk.get);
  const preferences = !!state.preferences;
  const colors = deviceColors(state.devices?.peers || []);
  const panel = React.useRef(null);
  React.useEffect(()=>{
    const el = panel.current;
    const vp = window.visualViewport;
    if (!el || !vp) return;
    const fit = () => {
      // WebKit can pan the visual viewport instead of resizing the layout.
      // Use only the space below this panel's actual top edge.
      const top = el.getBoundingClientRect().top;
      const available = Math.floor(vp.height + vp.offsetTop - top);
      if (available > 0) el.style.setProperty('--rd-available-height',available+'px');
    };
    fit();
    vp.addEventListener('resize',fit);
    vp.addEventListener('scroll',fit);
    window.addEventListener('resize',fit);
    return ()=>{
      vp.removeEventListener('resize',fit);
      vp.removeEventListener('scroll',fit);
      window.removeEventListener('resize',fit);
    };
  },[]);
  const [browse, setBrowse] = React.useState(!request?.entry && !request?.resume);
  React.useEffect(() => {
    let stopped = false, timer, tick = 0;
    const poll = async () => {
      if (stopped) return;
      if (!document.hidden && !desk.get().preferences) {
        await desk.sync();
        if (stopped) return;
        const s = desk.get();
        if (++tick % 2 === 0) void desk.verifyNative();
        if (tick % 5 === 0 && !s.loading && !s.error && s.selection?.workspaceId) {
          void desk.list(s.selection.workspaceId, true);
        }
        for (const key of s.visible) {
          const p = s.panes.find(item => item.key === key);
          if (p?.busy || tick % 3 === 0) void desk.refresh(key);
        }
      }
      if (!stopped) timer = setTimeout(poll, 2400);
    };
    setBrowse(!request?.entry && !request?.resume);
    void desk.open(request?.target,{preferences:!!request?.preferences, entry:request?.entry, resume:request?.resume}).then(() => {
      if (!stopped) timer = setTimeout(poll, 2400);
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [request, desk]);
  React.useEffect(()=>()=>desk.hide(),[desk]);
  const error = errorRenderer(text);
  const paneName = p => p.blocked === 'HIDDEN' ? text('已收起', 'Collapsed') :
    p.blocked ? text('暂停访问', 'Access paused') : p.title || text('新会话', 'New session');
  const activate = key => {desk.preferences(false);setBrowse(false);void desk.focus(key);};
  const current = state.panes.findIndex(p=>p.key===state.focused);
  const switching = preferences || (!state.sidebar && browse) || current<0;
  return <section ref={panel} data-dsh-session-desk="" aria-label={text('多端会话', 'Device sessions')}
    onKeyDown={event=>{ if (event.target.tagName==='TEXTAREA') event.stopPropagation(); }}>
    <style>{deskCss}</style>
    <header className="rdTop">
      <button className="rdClose" aria-label={text('返回本机会话','Back to local chat')} title={text('返回本机会话','Back to local chat')} onClick={onClose}>←</button>
      {!state.sidebar && <button className="rdBrowseToggle" aria-pressed={browse} onClick={()=>{desk.preferences(false);setBrowse(v=>!v);}}><Computer/>{text('设备','Devices')}</button>}
      <div className="rdTabs">
        {state.panes.map(p => <button key={p.key} title={paneName(p)} aria-pressed={!preferences && state.visible.includes(p.key)}
          onClick={() => activate(p.key)}>
          {p.name || p.target} · {paneName(p)}</button>)}
      </div>
      <div className="rdCompact">
        {state.panes.length>0 && <label>
          <span className={switching ? undefined : 'rdCountLabel'}>{text('会话','Chats')}</span>
          {!switching && (current+1)+'/'+state.panes.length}
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>
          <select data-desk-switch="" aria-label={text('切换会话','Switch chat')} value={switching?'':state.focused}
            onChange={e=>{if(e.target.value)activate(e.target.value);}}>
            {switching && <option disabled value="">{text('选择会话','Choose a chat')}</option>}
            {state.panes.map(p=><option key={p.key} value={p.key}>{p.name || p.target} · {paneName(p)}</option>)}
          </select>
        </label>}
      </div>
      <button data-desk-settings="" aria-pressed={preferences} onClick={() => desk.preferences(!preferences)}>{text('设备管理', 'Device management')}</button>
    </header>
    {error(state.problem)}
    {state.atLimit && <div className="rdError" role="alert">{text('已打开 6 个原生会话，请先关闭一个会话面板。','Six native chats are open. Close a pane to open another.')}</div>}
    {preferences ? <section className="rdPreferences">
      <h2>{text('设备管理', 'Device management')}</h2>
      {policy?.(text)}
    </section> : null}
      <div hidden={preferences} className={'rdBody' + (!state.sidebar && (browse || !state.visible.length) ? ' rdBrowse' : '')}>
        {!state.sidebar && (browse || !state.visible.length) && <aside className="rdNav">
          <DeviceTree desk={desk} state={state} colors={colors} text={text} onShow={()=>setBrowse(false)}/>
        </aside>}
        <div className="rdMain">
          {!state.visible.length && <div className="rdEmpty">
            <Computer size={30}/>
            <strong>{text('选择机器，打开会话', 'Choose a device to get started')}</strong>
            <p>{text('展开左侧的机器可新建或继续会话。打开第二条会话即可并排查看。', 'Choose a device on the left to start or resume a chat. Open another to view both side by side.')}</p>
          </div>}
          <div className="rdPanes">
            {state.panes.filter(p=>state.visible.includes(p.key) || (p.native && !p.blocked)).map(p=>{
              const Component=p.native ? NativePane : Pane;
              return <Component key={p.key} p={p} title={paneName(p)} desk={desk} text={text} error={error}
                hidden={!state.visible.includes(p.key)} focused={state.focused===p.key} color={colors.get(p.target)}/>;
            })}
          </div>
        </div>
      </div>
  </section>;
}

function NativePane({p,title,desk,text,error,focused,color,hidden}) {
  const frame=React.useRef(null);
  const [large,enlarge]=React.useState(false);
  const [state,setState]=React.useState('loading');
  const [attempt,retry]=React.useState(0);
  React.useEffect(()=>{
    if(p.blocked || !frame.current)return;
    const el=frame.current;
    const origin=location.origin;
    const nonce=requestId();
    let done=false;
    const fail=()=>{done=true;setState('failed');};
    const timeout=window.setTimeout(fail,45000);
    const matches=data=>data?.target===p.target && data.instance===p.instance;
    const receive=event=>{
      if(event.origin!==origin || !el.contentWindow || event.source!==el.contentWindow)return;
      const data=event.data;
      if(data?.type==='relay-native-error' && (!data.nonce || data.nonce===nonce))return fail();
      if(!matches(data))return;
      if(['relay-native-title','relay-native-navigated'].includes(data.type) && data.nonce===nonce && done) {
        if(!desk.nativeOpened(p.key,data))fail();
        return;
      }
      if(done)return;
      if(data.type==='relay-native-ready'){
        el.contentWindow.postMessage({type:'relay-native-open',nonce,...address(p),sessionId:p.sessionId},origin);
      } else if(data.type==='relay-native-opened' && data.nonce===nonce){
        if (!desk.nativeOpened(p.key,data))return fail();
        done=true;
        window.clearTimeout(timeout);
        setState('visible');
      }
    };
    const focus=()=>desk.markFocused(p.key);
    const loaded=()=>{
      try {el.contentWindow.addEventListener('focus',focus);}
      catch { fail(); }
    };
    setState('loading');
    window.addEventListener('message',receive);
    el.addEventListener('load',loaded);
    const base=new URL(p.local?'index.html':'dsh-native/'+p.instance+'/',document.baseURI);
    if(base.origin===origin && (p.local || /^[a-f0-9]{32}$/.test(p.instance))) el.src=base.href+'#dsh-relay-native=1';
    else fail();
    return ()=>{
      window.clearTimeout(timeout);
      window.removeEventListener('message',receive);
      el.removeEventListener('load',loaded);
      try {el.contentWindow?.removeEventListener('focus',focus);}catch {}
    };
    // A blank getting its real session ID is not a reason to reload its composer.
  },[desk,p.key,p.blocked,attempt]);
  const name=p.name||p.target;
  React.useEffect(()=>{if(hidden || !focused)enlarge(false)},[hidden,focused]);
  return <section hidden={hidden} className="rdPane" data-expanded={large||undefined} data-desk-pane={p.target} data-session-id={p.sessionId} data-focused={focused||undefined}>
    <div className="rdPaneTop rdNativeTop">
      <span><i className="rdMarker" style={color}/>{name}{p.workspace && p.workspace!==name ? ' · '+p.workspace : ''}</span>
      <button className="rdExpand" aria-label={large?text('还原会话','Restore pane'):text('展开会话','Expand pane')}
        title={large?text('还原会话','Restore pane'):text('展开会话','Expand pane')} onClick={()=>{desk.markFocused(p.key);enlarge(!large)}}>
        <svg width="15" height="15" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true"><path d={large?"M6 1v5H1M10 15v-5h5M1 6l5-5m9 9-5 5":"M2 7V2h5M14 9v5H9M2 2l5 5m7 7-5-5"}/></svg>
      </button>
      <button aria-label={text('关闭会话面板','Close pane')} onClick={()=>desk.close(p.key)}>×</button>
    </div>
    <div className="rdNative">
      {p.blocked ? error(p.blocked) : <>
        <iframe ref={frame} key={attempt} data-native-view={p.target} referrerPolicy="no-referrer"
          style={{visibility:state==='visible'?'visible':'hidden'}} title={name+' · '+title}/>
        {state!=='visible' && <div className="rdWait" role="status">
          {state==='loading' ? text('正在打开原生会话…','Opening original conversation…') : <>
            <p>{text('无法显示目标机的会话，请检查连接和设备权限。','Check the device connection and permissions.')}</p>
            <button onClick={()=>retry(v=>v+1)}>{text('重新打开','Try again')}</button>
          </>}
        </div>}
      </>}
    </div>
  </section>;
}

function Pane({ p, title, desk, text, error, focused, color }) {
  const log = React.useRef(null);
  const following = React.useRef(true);
  React.useEffect(() => {
    if (log.current && following.current) log.current.scrollTop = log.current.scrollHeight;
  }, [p.messages,focused]);
  const disabled = !!p.blocked || !!p.pending || p.loading;
  React.useEffect(()=>{
    const el = log.current;
    if (!el || typeof ResizeObserver==='undefined') return;
    const observer = new ResizeObserver(()=>{
      if (following.current && el.clientHeight) el.scrollTop=el.scrollHeight;
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  const submit = () => { following.current = true; void desk.submit(p.key); };
  const destination = p.name || p.target;
  return <section className="rdPane" data-desk-pane={p.target} data-session-id={p.sessionId} data-focused={focused || undefined}>
    <div className="rdPaneTop">
      <div><strong><span aria-hidden="true" className="rdMarker" style={color}/>{destination}</strong>
        <div title={title}>{p.workspace && p.workspace + ' / '}{title}</div>
      </div>
      <button aria-label={text('关闭会话面板', 'Close pane')} disabled={p.pending} onClick={() => {
        if (!p.draft || window.confirm(text('关闭此面板并丢弃未发送的草稿？', 'Close this pane and discard its draft?'))) desk.close(p.key);
      }}>×</button>
    </div>
    <div className="rdLog" ref={log} onScroll={({ currentTarget: el }) => {
      following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }}>
      {p.loading && <p>{text('读取会话…', 'Loading messages…')}</p>}
      {error(p.blocked)}
      {!p.blocked && p.truncated && <p>{text('仅展示最近的消息，完整记录请在目标机查看。', 'Recent messages only. Open the original session for its full history.')}</p>}
      {!p.blocked && p.messages.map((m, i) => <div className={'rdMessage ' + (m.role === 'user' ? 'rdMine' : '')} key={i}>
        <small>{m.role === 'user' ? text('你', 'You') : destination}</small>
        <div>{m.text}</div>
      </div>)}
      {!p.sessionId && !p.blocked && <p>{text('首条消息将在所选工作区创建会话。', 'Your first message starts a session in this workspace.')}</p>}
      {p.busy && <p role="status">{text('正在运行…', 'Running…')}</p>}
    </div>
    <div className="rdCompose">
      {!p.blocked && error(p.error === 'TOO_LARGE' ? 'MESSAGE_TOO_LARGE' : p.error || p.readError)}
      <textarea rows="3" onFocus={()=>desk.markFocused(p.key)} readOnly={disabled} value={p.draft} aria-label={text('发送到 ', 'Send to ') + destination}
        placeholder={text('发送到 ', 'Send to ') + destination} onChange={event => desk.draft(p.key, event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!p.busy && !disabled) submit();
          }
        }}/>
      <div className="rdComposeBar"><small>{p.target}</small>
        {p.busy ? <button data-desk-cancel="" disabled={disabled} onClick={() => desk.submit(p.key, 'cancel')}>{text('停止', 'Stop')}</button> :
          <button data-desk-send="" className="rdPrimary" title="Ctrl / ⌘ + Enter" disabled={disabled || !p.draft.trim()} onClick={submit}>
            {p.pending ? text('发送中…', 'Sending…') : text('发送', 'Send')}</button>}
      </div>
    </div>
  </section>;
}

const deskCss = `
[data-dsh-session-desk],[data-dsh-session-tree] {
  --rd-base: var(--dsw-alias-bg-layer-1, #fff);
  --rd-ink: var(--dsw-alias-label-primary, #152334);
  --rd-muted: var(--dsw-alias-label-secondary, #616e80);
  --rd-line: var(--dsw-alias-border-l2, #dae0e7);
  --rd-bg: #f5f7fa; --rd-highlight: #e3edfc; --rd-blue: #245bb6; --rd-warn: #a74c19;
  color:var(--rd-ink);font-family:inherit;font-size:14px;line-height:1.5;
}
[data-dsh-session-desk]{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0;overflow:hidden;background:var(--rd-base);padding-top:var(--dsh-frame-top-clearance,0px)}
:is([data-dsh-session-desk],[data-dsh-session-tree]) *{box-sizing:border-box;min-width:0}
:is([data-dsh-session-desk],[data-dsh-session-tree]) :is(button,select,textarea){font:inherit;color:inherit;outline-offset:2px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button{padding:6px 10px;border:0;border-radius:8px;cursor:pointer;background:transparent;white-space:nowrap}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:disabled{opacity:.55;cursor:default}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button:enabled:hover{background:var(--dsw-alias-interactive-bg-hover,var(--rd-bg))}
:is([data-dsh-session-desk],[data-dsh-session-tree]) button[aria-pressed=true]{font-weight:550;background:var(--rd-highlight);color:var(--rd-blue)}
[data-dsh-session-desk] button.rdPrimary{background:#2463c9;color:white;font-weight:600;padding:6px 17px}
[data-dsh-session-desk] button.rdPrimary:enabled:hover{background:#2253ac}
:is([data-dsh-session-desk],[data-dsh-session-tree]) select{background:var(--rd-base);width:100%;border:1px solid var(--rd-line);border-radius:8px;padding:6px}
:is([data-dsh-session-desk],[data-dsh-session-tree]) p{color:var(--rd-muted);margin:5px 0;font-size:13px;overflow-wrap:anywhere}
[data-dsh-session-desk] small{color:var(--rd-muted);font-size:12px}
.rdTop,.rdTabs,.rdItem,.rdPaneTop,.rdComposeBar,.rdCategory,.rdBrowseToggle{display:flex;align-items:center;gap:7px}
.rdTop{padding:8px 14px;min-height:52px;border-bottom:1px solid var(--rd-line);flex-shrink:0;-webkit-app-region:drag}
.rdTop button,.rdTabs{-webkit-app-region:no-drag}
.rdTop button.rdClose,.rdPaneTop button{font-size:20px;line-height:1;padding:6px 9px;color:var(--rd-muted)}
.rdTop>[data-desk-settings]{flex-shrink:0;font-size:13px}
.rdBody,.rdPanes{display:flex;min-height:0;flex:1}
.rdNav,.rdMain,.rdPane,.rdGroup{display:flex;flex-direction:column;min-height:0}
.rdMain,.rdPane{flex:1}
.rdNav{width:clamp(214px,21vw,270px);background:var(--rd-bg);border-right:1px solid var(--rd-line);padding:12px;overflow:auto}
.rdTree{padding:4px 0 6px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}

.rdTree .rdCategory{display:flex;align-items:center;font-size:12px;line-height:17px;width:100%;color:var(--rd-muted);padding:6px 8px}
.rdCategory span{margin-left:auto;font-variant-numeric:tabular-nums}
.rdCategory[aria-expanded=true] .rdCaret{transform:rotate(45deg) translateY(-1px)}
.rdCaret{height:5px;width:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);margin:0 4px 0 1px}
.rdTree .rdItem{width:100%;text-align:left;font-size:13px;padding:5px 8px}
.rdTree .rdItem svg{flex-shrink:0}
.rdTree .rdShortcut{color:var(--rd-muted);padding-left:30px;font-size:12px}
.rdItem span,.rdPaneTop>div>div,.rdPaneTop strong,.rdComposeBar small,.rdTabs button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rdDot,.rdPaneTop button,.rdComposeBar button{margin-left:auto;flex-shrink:0}
.rdDot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#18a379}
.rdItem:disabled .rdDot{background:var(--rd-muted)}
.rdGroup{margin:3px 0 6px 15px;padding:3px 1px 2px 10px;border-left:1px solid var(--rd-line);gap:3px;font-size:13px}
.rdGroup>.rdLabel{display:none}
.rdGroup .rdNew{color:var(--rd-blue);text-align:left;padding:5px 7px}
.rdTree .rdError{font-size:12px;padding:5px}
.rdTabs{overflow:auto;flex:1;scrollbar-width:thin;font-size:13px}
.rdTabs button{max-width:212px;flex-shrink:0}
.rdEmpty{margin:auto;text-align:center;padding:25px;max-width:480px}
.rdEmpty strong{font-size:18px;display:block;margin-bottom:12px}
.rdEmpty+.rdPanes,.rdBody[hidden],.rdPane[hidden]{display:none}
.rdNative{display:flex;flex:1;position:relative;min-height:0}
.rdNative iframe{display:block;flex:1;width:100%;height:100%;border:0}
.rdPane .rdNativeTop{padding:2px 6px 2px 14px;border-bottom:1px solid var(--rd-line);font-size:13px}
.rdNativeTop .rdMarker{display:inline-block;vertical-align:1px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor;color:var(--rm-light,var(--rd-blue))}
.rdPane[data-expanded]{position:fixed;inset:var(--dsh-frame-top-clearance,0px) 0 0;z-index:1050;background:var(--rd-base)}
.rdNativeTop button+button{margin-left:0}
.rdNativeTop .rdExpand{display:inline-flex;align-items:center;justify-content:center}
.rdNativeTop>span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rdWait{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--rd-base);padding:12px;text-align:center}
.rdPane+.rdPane{border-left:1px solid var(--rd-line)}
.rdPaneTop{padding:14px 18px}
.rdPaneTop>div>div{font-size:12px;color:var(--rd-muted)}
.rdPaneTop strong{display:block;color:var(--rd-blue);font-size:15px}
.rdLog{flex:1;overflow:auto;padding:12px 20px 20px;overscroll-behavior:contain;user-select:text}
.rdMessage{padding:0 0 22px;overflow-wrap:anywhere}
.rdMessage small{display:block;margin-bottom:4px}
.rdMessage>div{white-space:pre-wrap}
.rdMine{text-align:right}
.rdMine>div{display:inline-block;max-width:93%;background:var(--rd-bg);padding:9px 14px;text-align:left;border-radius:14px}
.rdCompose{margin:0 14px 14px;padding:10px 12px;border:1px solid var(--rd-line);border-radius:14px}
.rdCompose:focus-within{border-color:var(--rd-blue)}
.rdCompose textarea{display:block;border:0;background:transparent;width:100%;resize:vertical;max-height:28vh;outline:none}
.rdComposeBar{margin-top:7px}
.rdError{color:var(--rd-warn);font-size:13px;padding:8px;overflow-wrap:anywhere}
.rdPreferences{margin:0 auto;width:min(760px,100%);overflow:auto;padding:22px 18px}
.rdPreferences h2{font-size:18px;margin:0 0 8px}
body[data-ds-dark-theme] :is([data-dsh-session-desk],[data-dsh-session-tree]){
   --rd-base:var(--dsw-alias-bg-layer-1,#171a21);--rd-ink:var(--dsw-alias-label-primary,#eee);
   --rd-muted:var(--dsw-alias-label-secondary,#a0aab8);--rd-line:var(--dsw-alias-border-l2,#373d47);
   --rd-bg:#232830;--rd-highlight:#253d5a;--rd-blue:#91c6ff;--rd-warn:#ffb389;color-scheme:dark
}
.rdCompact,.rdMarker{display:none}
.rdTree .rdGlyph{display:flex;flex:none}
@media (max-width:767px), (max-width:1023px) and (pointer:coarse){
 [data-dsh-session-desk]{max-height:var(--rd-available-height,100dvh);padding-inline:env(safe-area-inset-left,0px) env(safe-area-inset-right,0px)}
 [data-dsh-session-desk] button{min-height:44px;touch-action:manipulation}
 [data-dsh-session-desk] :is(select,textarea){font-size:16px}
 [data-dsh-session-desk] select{min-height:44px}
 .rdTop{padding:3px 7px;gap:4px;min-height:50px}
 .rdTop .rdTabs{display:none}
 .rdTop button.rdClose,.rdPaneTop button{width:44px;flex:none}
 .rdTop .rdBrowseToggle,.rdTop>[data-desk-settings]{padding:4px 7px;font-size:13px;gap:4px}
 .rdCompact{display:flex;flex:1;justify-content:center}
 .rdCompact label{position:relative;display:flex;align-items:center;justify-content:center;min-height:44px;gap:3px;font-size:13px;font-weight:550;white-space:nowrap}
 .rdCompact select{position:absolute;inset:0;opacity:0;cursor:pointer;height:100%}
 .rdCompact label:focus-within{outline:2px solid var(--rd-blue);border-radius:6px}
 .rdBody.rdBrowse .rdNav{width:100%;padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));border:none;overflow:hidden}
 .rdBody.rdBrowse .rdMain,.rdPane:not([data-focused]){display:none}
 .rdTree{overflow-y:auto;overflow-x:hidden;flex:1}
 .rdTree .rdCategory{font-size:13px}
 .rdTree .rdItem{font-size:15px;gap:10px}
 .rdTree .rdGroup{gap:5px}
 .rdTree .rdGlyph,.rdMarker{color:var(--rm-light,var(--rd-blue))}
 body[data-ds-dark-theme] :is(.rdTree .rdGlyph,.rdMarker){color:var(--rm-dark,var(--rd-blue))}
 .rdMarker{display:inline-block;vertical-align:2px;margin-right:7px;border-radius:50%;width:8px;height:8px;background:currentColor}
 .rdPaneTop{padding:6px 5px 7px 15px;border-bottom:1px solid var(--rd-line)}
 .rdPaneTop strong{color:var(--rd-ink)}
 .rdLog{padding:15px 14px;overflow-wrap:anywhere;line-height:1.6;font-size:15px}
 .rdMessage{padding-bottom:17px}
 .rdCompose{margin:5px 10px max(10px,env(safe-area-inset-bottom,0px));padding:7px 7px 7px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:5px}
 /* DSH's fixed 34px diagnostics launcher sits 16px from the right edge. */
 body:has(button[aria-label*="Host CPU"]) .rdCompose{margin-right:58px}
 .rdCompose .rdError{grid-column:1/-1;max-height:64px;overflow:auto}
 .rdCompose textarea{font-size:16px;height:68px;line-height:22px;resize:none;padding:4px 0;overflow:auto}
 .rdComposeBar{margin:0}
 .rdComposeBar small{display:none}
 .rdPreferences{min-height:0;padding:14px 14px calc(20px + env(safe-area-inset-bottom,0px));overscroll-behavior:contain}
}
@media (max-height:500px) and (max-width:1023px){
 .rdPaneTop{padding-block:0}
 .rdCompose textarea{height:44px}
 .rdCompose{padding-block:3px;margin-block:2px max(4px,env(safe-area-inset-bottom,0px))}
}
@media (max-width:375px){.rdTop .rdBrowseToggle svg,.rdTop .rdCountLabel{display:none}}
`;
