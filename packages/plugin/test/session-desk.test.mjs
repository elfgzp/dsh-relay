import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Exercise the client state machine without a real Host or a DOM.
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../client/session-desk.jsx', import.meta.url))],
  write: false, bundle: true, format: 'cjs', external: ['react'], platform: 'browser',
});
const deskModule = { exports: {} };
new Function('module', 'require', outputFiles[0].text)(deskModule, id => {
  assert.equal(id, 'react');
  return {};
});
const { createSessionDesk } = deskModule.exports;

function error(code) { return Object.assign(new Error(code), { code }); }
function fixture() {
  const peers = ['a', 'b', 'c'].map(id => ({ id, name: id, instance: id + '1', local: id === 'a', capable: true, online: true }));
  const workspaces = [{ id: 'work', name: 'Work' }];
  const devices = { self: 'a', instance: 'a1', peers, workspaces };
  const calls = [];
  const row = { id: 'same', title: 'Title', workspaceId: 'work' };
  const rpc = {
    devices: () => structuredClone(devices),
    catalog: () => ({ workspaces }),
    list: () => [row],
    read: ({ target, sessionId }) => ({ ...row, id: sessionId, busy: false, messages: [{ role: 'assistant', text: target }] }),
    send: () => ({ ok: true }),
    create: () => ({ ...row, id: 'created' }),
    cancel: () => ({ ok: true }),
  };
  const desk = createSessionDesk(async p => { calls.push({ ...p }); return rpc[p.op](p); });
  return { desk, devices, calls, rpc, row };
}
function hold() {
  let resume;
  const promise = new Promise(r => { resume = r; });
  return { promise, resume };
}
test('Native panes never issue a legacy text prompt or follow another generation',async()=>{
  const {desk,devices,calls,row}=fixture();
  devices.peers[1].native=true;
  await desk.open('b');await desk.show(row);
  const p=desk.get().panes[0];
  assert.equal(p.native,true);
  desk.draft(p.key,'message');await desk.submit(p.key);
  assert.equal(calls.some(c=>['read','send','create'].includes(c.op)),false);
  assert.equal(desk.nativeOpened(p.key,{...p,sessionId:'different'}),false);
  devices.peers[1].instance='b2';await desk.sync();
  assert.equal(desk.nativeOpened(p.key,p),false);
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
});
test('A native new chat only bookmarks its confirmed workspace and session',async()=>{
  const {desk,devices}=fixture();devices.peers[1].native=true;
  await desk.open('b');await desk.show();
  const p=desk.get().panes[0],data={...p,sessionId:'created'};
  assert.equal(desk.nativeOpened(p.key,{...data,workspaceId:'wrong'}),false);
  assert.equal(desk.nativeOpened(p.key,data),true);
  assert.equal(desk.get().panes[0].sessionId,'created');
});

test('No background probing. Local Host can also be selected.', async () => {
  const { desk, calls } = fixture();
  await desk.open();
  assert.deepEqual(calls, [{ op: 'devices' }]);
  await desk.select('a');
  assert.deepEqual(calls.map(c => c.op), ['devices', 'catalog', 'list']);
  assert.equal(desk.get().sessions[0].id, 'same');
});

test('Device management opens for an unpaired target without probing it', async () => {
  const { desk, devices, calls } = fixture();
  devices.peers[1].pairing = true;
  await desk.open('b', { preferences: true });
  assert.equal(desk.get().preferences, true);
  assert.deepEqual(calls, [{ op: 'devices' }]);
  assert.equal(desk.get().error, undefined);
  desk.preferences(false);
  assert.equal(desk.get().preferences, false);
  desk.preferences(true);
  desk.hide();
  assert.equal(desk.get().preferences, false);
});

test('Turning off mutual access locks open remote history and keeps drafts private', async () => {
  const { desk, devices, calls, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const { key } = desk.get().panes[0];
  desk.draft(key, 'draft');
  devices.peers[1].mutual = false;
  calls.length = 0;
  await desk.sync();
  const p = desk.get().panes[0];
  assert.equal(p.blocked, 'DENIED');
  assert.deepEqual(p.messages, []);
  assert.equal(p.draft, 'draft');
  assert.deepEqual(desk.get().sessions, []);
  await desk.submit(key);
  await desk.select('b');
  assert.equal(desk.get().error, 'DENIED');
  assert.deepEqual(calls, [{ op: 'devices' }]);
});

test('Same ID on different Hosts stays separate, drafts survive dismissal and reload', async () => {
  const { desk, calls, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const left = desk.get().panes[0];
  desk.draft(left.key, 'left');
  await desk.select('c');
  await desk.show(row);
  const right = desk.get().panes[1];
  desk.draft(right.key, 'right');
  assert.notEqual(left.key, right.key);
  assert.deepEqual(desk.get().panes.map(p => p.messages[0].text), ['b', 'c']);
  desk.hide();
  assert.deepEqual(desk.get().panes.map(p => p.messages.length), [0, 0]);
  await desk.open();
  assert.deepEqual(desk.get().panes.map(p => p.draft), ['left', 'right']);
  await desk.submit(left.key);
  const send = calls.find(c => c.op === 'send');
  assert.deepEqual(send, { op: 'send', target: 'b', instance: 'b1', workspaceId: 'work', sessionId: 'same', text: 'left', requestId: send.requestId });
  assert.match(send.requestId, /^[a-zA-Z0-9-]{16,80}$/);
  assert.equal(desk.get().panes[1].draft, 'right');
});

test('A failed first message keeps its ID and draft. A double click cannot create twice.', async () => {
  const { desk, calls, rpc } = fixture();
  await desk.open('b');
  await desk.show();
  const key = desk.get().panes[0].key;
  desk.draft(key, 'hello');
  const saved = rpc.create;
  rpc.create = () => { throw error('TIMEOUT'); };
  await Promise.all([desk.submit(key), desk.submit(key)]);
  assert.equal(desk.get().panes[0].draft, 'hello');
  assert.equal(desk.get().panes[0].error, 'TIMEOUT');
  rpc.create = saved;
  await desk.submit(key);
  const attempts = calls.filter(c => c.op === 'create');
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].requestId, attempts[1].requestId);
  assert.equal(desk.get().panes[0].sessionId, 'created');
  desk.draft(key, 'second');
  await desk.submit(key);
  assert.equal(calls.find(c => c.op === 'send').sessionId, 'created');
});

test('Peer changed or disconnected during read cannot reveal stale history or accept input', async () => {
  for (const change of [{ online: false }, { instance: 'b2' }, { capable: false }]) {
    const { desk, calls, rpc, row, devices } = fixture();
    await desk.open('b');
    await desk.show(row);
    const key = desk.get().panes[0].key;
    desk.draft(key, 'remain');
    const pending = hold();
    rpc.read = () => pending.promise;
    const read = desk.refresh(key);
    Object.assign(devices.peers[1], change);
    await desk.sync();
    pending.resume({ ...row, messages: [{ role: 'assistant', text: 'late' }] });
    await read;
    const pane = desk.get().panes[0];
    assert.deepEqual(pane.messages, []);
    assert.equal(pane.draft, 'remain');
    assert.ok(pane.blocked);
    await desk.submit(key);
    assert.ok(!calls.some(c => c.op === 'send'));
  }
});

test('DENIED clears device contents and lists, preserves unsent text and prevents retry', async () => {
  const { desk, rpc, calls, row } = fixture();
  await desk.open('c');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, 'private');
  rpc.read = () => { throw error('DENIED'); };
  await desk.refresh(key);
  assert.equal(desk.get().panes[0].blocked, 'DENIED');
  assert.equal(desk.get().panes[0].draft, 'private');
  assert.deepEqual(desk.get().sessions, []);
  assert.doesNotMatch(JSON.stringify(desk.get()), /Title/);
  await desk.submit(key);
  assert.ok(!calls.some(c => c.op === 'send'));
});

test('Late catalogs and stale lists do not overwrite a different target', async () => {
  const { desk, rpc, row } = fixture();
  await desk.open();
  const pending = hold();
  rpc.list = p => p.target === 'b' ? pending.promise : [{ ...row, title: 'current' }];
  const first = desk.select('b');
  await desk.select('c');
  pending.resume([{ ...row, title: 'late' }]);
  await first;
  assert.equal(desk.get().sessions[0].title, 'current');
});

test('Limit typed bytes, scope cancel to the displayed remote workspace', async () => {
  const { desk, rpc, calls, row } = fixture();
  await desk.open('c');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, '文'.repeat(4097));
  await desk.submit(key);
  assert.equal(desk.get().panes[0].error, 'TOO_LARGE');
  assert.equal(calls.some(c => c.op === 'send'), false);
  rpc.read = () => ({ ...row, busy: true, messages: [] });
  await desk.refresh(key);
  await desk.submit(key, 'cancel');
  const cancel = calls.find(c => c.op === 'cancel');
  assert.deepEqual(cancel, { op: 'cancel', target: 'c', instance: 'c1', sessionId: 'same', workspaceId: 'work', requestId: cancel.requestId });
});

test('Reconnect never routes an old draft to the replacement connection', async () => {
  const { desk, devices, row, calls } = fixture();
  await desk.open('b');
  await desk.show(row);
  const key = desk.get().panes[0].key;
  desk.draft(key, 'unsent');
  devices.instance = 'a2';
  devices.peers[0].instance = 'a2';
  await desk.sync();
  const [item] = desk.get().panes;
  assert.equal(item.draft, 'unsent');
  assert.equal(item.blocked, 'OFFLINE');
  assert.deepEqual(item.messages, []);
  await desk.submit(key);
  assert.equal(calls.some(c => c.op === 'send'), false);
});

test('Tab switches revalidate a non-visible chat before replaying its messages', async () => {
  const { desk, row, rpc } = fixture();
  await desk.open('a');
  await desk.show(row);
  await desk.select('b');
  await desk.show(row);
  const key = desk.get().panes[1].key;
  await desk.select('c');
  await desk.show(row);
  assert.deepEqual(desk.get().panes[1].messages, []);
  const pending = hold();
  rpc.read = () => pending.promise;
  const show = desk.focus(key);
  assert.deepEqual(desk.get().panes[1].messages, []);
  pending.resume({ ...row, messages: [{ role: 'assistant', text: 'current' }], truncated: true });
  await show;
  const displayed = desk.get().panes[1];
  assert.equal(displayed.messages[0].text, 'current');
  assert.equal(displayed.truncated, true);
});

test('Loss of the current workspace clears the transcript and makes the pane read-only', async () => {
  const { desk, rpc, row } = fixture();
  await desk.open('b');
  await desk.show(row);
  const { key } = desk.get().panes[0];
  rpc.read = () => { throw error('WORKSPACE_NOT_FOUND'); };
  await desk.refresh(key);
  assert.deepEqual(desk.get().panes[0].messages, []);
  assert.equal(desk.get().panes[0].blocked, 'WORKSPACE_NOT_FOUND');
});


test('Pages merge by session id, retain older pages on refresh and stop on repeated cursor', async () => {
  const { desk, rpc, calls, row } = fixture();
  const item = id => ({ ...row, id });
  rpc.list = p => {
    assert.equal(p.page, true);
    return p.after ? { items: [item('2'), item('3')], next: '3' } :
      { items: [item('1'), item('2')], next: '2' };
  };
  await desk.open('c');
  assert.equal(desk.get().next, '2');
  await Promise.all([desk.more(), desk.more()]);
  assert.deepEqual(calls.filter(c => c.op === 'list').map(c => c.after), [undefined, '2']);
  assert.deepEqual(desk.get().sessions.map(c => c.id), ['1', '2', '3']);
  rpc.list = p => p.after ? { items: [item('3')], next: '3' } : { items: [item('0'), item('1')], next: '1' };
  await desk.list('work', true);
  assert.deepEqual(desk.get().sessions.map(c => c.id), ['0', '1', '2', '3']);
  assert.equal(desk.get().next, '3');
  await desk.more();
  assert.equal(desk.get().next, null);
});

test('Delayed page cannot append to another host and failed next page keeps previous rows', async () => {
  const { desk, rpc, row } = fixture();
  const pending = hold();
  rpc.list = p => p.after ? pending.promise : { items: [row], next: row.id };
  await desk.open('a');
  const loading = desk.more();
  await desk.list('work', true);
  await desk.select('b');
  pending.resume({ items: [{ ...row, id: 'stale' }], next: 'stale' });
  await loading;
  assert.deepEqual(desk.get().sessions, [row]);
  assert.equal(desk.get().next, row.id);
  rpc.list = () => { throw error('HOST_ERROR'); };
  await desk.more();
  assert.equal(desk.get().moreError, 'HOST_ERROR');
  assert.equal(desk.get().next, row.id);
  assert.deepEqual(desk.get().sessions, [row]);
  rpc.list = () => { throw error('DENIED'); };
  await desk.more();
  assert.equal(desk.get().next, null);
  assert.deepEqual(desk.get().sessions, []);
});

test('An archived chat does not block other chats or clear the list on that device', async () => {
  const { desk, rpc, row } = fixture();
  const second = { ...row, id: 'second' };
  rpc.list = () => [row, second];
  await desk.open('b');
  await desk.show(row);
  await desk.show(second);
  const [left, right] = desk.get().panes;
  rpc.read = () => { throw error('SESSION_NOT_FOUND'); };
  await desk.refresh(left.key);
  const [archived, untouched] = desk.get().panes;
  assert.equal(archived.blocked, 'SESSION_NOT_FOUND');
  assert.deepEqual(archived.messages, []);
  assert.deepEqual(untouched, right);
  assert.ok(desk.get().sessions.some(item => item.id === second.id));
  assert.equal(desk.get().error, null);
});

test('machine categories are exclusive, available first, and do not change routing order',()=>{
 const devices=[
  {id:'b',online:false,capable:true},
  {id:'a',online:true,capable:false},
  {id:'d',online:true,capable:true},
  {id:'c',online:true,capable:true,local:true},
 ];
 const groups=deskModule.exports.machineGroups(devices);
 assert.deepEqual(groups.map(g=>[g.kind,...g.peers.map(p=>p.id)]),[
  ['local','c'],['online','d'],['upgrade','a'],['offline','b'],
 ]);
 assert.equal(devices[0].id,'b');
 assert.deepEqual(deskModule.exports.machineGroups([]),[]);
});

test('expanding sidebar alone never resumes a hidden transcript',async ()=>{
  const {desk,row,calls}=fixture();
  await desk.open('b');
  await desk.show(row);
  desk.hide();
  calls.length=0;
  await desk.open(null,{preview:true});
  assert.equal(desk.get().preview,true);
  assert.ok(!calls.some(r=>r.op==='read'));
  await desk.open();
  assert.ok(calls.some(r=>r.op==='read'));
});

test('picker aimed at a disconnected machine must not expose the previous machine composer', async ()=>{
  const {desk, row, rpc, calls}=fixture();
  await desk.open('b'); await desk.show(row);
  const key=desk.get().visible[0];
  desk.draft(key,'only for B');
  desk.hide();
  const catalog=rpc.catalog;
  rpc.catalog=()=>{throw error('DENIED');};
  await desk.open('c');
  assert.equal(desk.get().error,'DENIED');
  assert.deepEqual(desk.get().visible,[]);
  assert.equal(desk.get().panes[0].draft,'only for B');
  await desk.submit(key);
  assert.ok(!calls.some(c=>c.op==='send'));
  rpc.catalog=catalog;
  await desk.open('b');
  assert.equal(desk.get().focused,key);
});

test('index uses the requested host even for a row outside the first page, and rejects a stale device',async()=>{
  const {desk,devices,calls}=fixture();
  const entry={id:'older',peer:{...devices.peers[1]},workspaceId:'work',title:'Old'};
  await desk.open('',{entry});
  assert.equal(desk.get().panes[0].messages[0].text,'b');
  assert.equal(desk.get().panes[0].sessionId,'older');
  desk.hide(); calls.length=0;
  devices.peers[1].instance='other';
  await desk.open('',{entry});
  assert.ok(!calls.some(r=>r.op==='read'));
  assert.equal(desk.get().panes[0].blocked,'OFFLINE');
});

test('Restart restores both destinations and focus after rechecking read permission, without writes', async () => {
  const { desk, calls } = fixture();
  const resume = {self:'a',instance:'a1',focus:1,entries:['b','c'].map(target=>({
    target, instance:target+'1', workspaceId:'work', sessionId:'same',
  }))};
  await desk.open('',{resume});
  const state=desk.get();
  assert.deepEqual(state.panes.map(p=>p.messages[0].text),['b','c']);
  assert.equal(state.focused,state.panes[1].key);
  assert.ok(state.panes.every(p=>p.draft===''));
  assert.deepEqual(calls.map(c=>c.op).sort(),['catalog','catalog','devices','read','read']);
});
test('Restart cannot rebind a replacement connection or restore a denied session', async () => {
  const { desk, rpc, calls }=fixture();
  rpc.read = () => { throw error('DENIED'); };
  const entries=['old','c1'].map((instance,i)=>({target:i?'c':'b',instance,workspaceId:'work',sessionId:'same'}));
  await desk.open('',{resume:{self:'a',instance:'a1',entries,focus:0}});
  assert.equal(desk.get().panes.length,0);
  assert.ok(calls.every(p=>p.target!=='b'&&['devices','catalog','read'].includes(p.op)));
});

test('A direct machine selection outranks an unfinished restart read', async () => {
  const { desk, rpc, row }=fixture();
  const pending=hold(), started=hold();
  rpc.read = () => { started.resume(); return pending.promise; };
  const resume={self:'a',instance:'a1',entries:[{target:'b',instance:'b1',workspaceId:'work',sessionId:row.id}]};
  const open=desk.open('',{resume});
  await started.promise;
  await desk.select('c');
  pending.resume({...row,messages:[]});
  await open;
  assert.equal(desk.get().panes.length,0);
  assert.equal(desk.get().selection.target,'c');
});

test('Bound full web clients without silently discarding another tab or its draft',async()=>{
  const {desk,devices,row}=fixture();
  devices.peers[1].native=true;
  await desk.open('b');
  for(let i=0;i<7;i++)await desk.show({...row,id:'session'+i},true);
  const state=desk.get();
  assert.equal(state.panes.length,6);
  assert.equal(state.panes[0].sessionId,'session0');
  assert.equal(state.atLimit,true);
  desk.close(state.panes[0].key);
  assert.equal(desk.get().atLimit,false);
  await desk.show({...row,id:'session6'},true);
  assert.equal(desk.get().panes.at(-1).sessionId,'session6');
});
