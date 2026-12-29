import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMachineIndex } from '../client/machine-index.js';

const workspace = { id: 'work', name: 'Main' };
const peer = (id, props) => ({ id, name: id, instance: id + '-1', online: true, capable: true, ...props });
const row = (id, updatedAt, workspaceId = 'work') => ({ id, title: id, updatedAt, workspaceId });
const pending = () => {
  let finish;
  const promise = new Promise(resolve => { finish = resolve; });
  return { finish, promise };
};

function fixture() {
  const devices = { self: 'here', instance: 'here-1', workspaces: [workspace, { id: 'alt', name: 'Other' }],
    peers: [peer('here', { local: true }), peer('desktop'), peer('offline', { online: false }), peer('older', { capable: false })] };
  const api = {
    devices: () => structuredClone(devices),
    localList: () => ({ items: [row('same', 4), row('other', 1, 'alt')], next: null }),
    catalog: () => ({ workspaces: [workspace] }),
    list: () => ({ items: [row('same', 5), row('test', 2), row('wrong scope', 8, 'alt')], next: 'test' }),
  };
  const calls = [];
  const index = createMachineIndex(async p => { calls.push(p); return api[p.op](p); });
  return { devices, api, calls, index };
}

test('Groups and flat view use identical metadata, no session bodies or per-folder local calls', async () => {
  const { index, calls } = fixture();
  const first = index.get();
  assert.equal(first, index.get());
  let changes = 0;
  const off = index.subscribe(() => ++changes);
  await index.refresh();
  const { rows, groups, loading, error } = index.get();
  assert.equal(loading, false);
  assert.equal(error, null);
  assert.equal(groups.length, 4);
  assert.equal(groups[2].error, 'OFFLINE');
  assert.equal(groups[3].error, 'UNAVAILABLE');
  assert.deepEqual(rows.map(r => [r.peer.id, r.id, r.updatedAt, r.workspaceName]), [
    ['desktop', 'same', 5, 'Main'], ['here', 'same', 4, 'Main'], ['desktop', 'test', 2, 'Main'], ['here', 'other', 1, 'Other'],
  ]);
  assert.equal(rows[0], groups[1].rows[0]);
  assert.deepEqual(calls.map(c => c.op).sort(), ['catalog', 'devices', 'list', 'localList']);
  assert.equal(calls.find(c => c.op === 'localList').target, 'here');
  assert.deepEqual(calls.find(c => c.op === 'list'),
    { target: 'desktop', instance: 'desktop-1', op: 'list', page: true, workspaceId: 'work' });
  off();
  const count = changes;
  index.clear();
  assert.ok(count > 0);
  assert.equal(changes, count);
  assert.equal(index.get().devices, null);
  assert.equal(index.get().rows.length, 0);
});

test('More deduplicates overlapping pages, refresh preserves depth and checks every loaded page', async () => {
  const { index, api, calls } = fixture();
  api.list = ({ after }) => after ? { items: [row('next', 4), row('old', 1)], next: null } :
    { items: [row('new', 10), row('next', 4)], next: 'next' };
  await index.refresh();
  await Promise.all([index.more('desktop'), index.more('desktop')]);
  assert.equal(calls.filter(c => c.after).length, 1);
  const ids = () => index.get().groups[1].rows.map(r => r.id);
  assert.deepEqual(ids(), ['new', 'next', 'old']);
  api.list = ({ after }) => after ? { items: [row('next', 5), row('recent', 3)], next: null } :
    { items: [row('newest', 11), row('new', 10)], next: 'new' };
  await index.refresh();
  assert.deepEqual(ids(), ['newest', 'new', 'next', 'recent']);
  assert.equal(index.get().groups[1].next, null);
  api.catalog = () => { throw { code: 'DENIED' }; };
  await index.refresh();
  assert.equal(index.get().groups[1].error, 'DENIED');
  assert.deepEqual(index.get().groups[1].workspaces, []);
  assert.deepEqual(ids(), []);
  assert.equal(index.get().rows.length, 2);
});

test('Changed device, revoked access and clear invalidate in-flight page and catalog results', async () => {
  const { index, api, devices } = fixture();
  await index.refresh();
  const page = pending();
  api.list = () => page.promise;
  const older = index.more('desktop');
  devices.peers[1].instance = 'new-instance';
  api.catalog = () => ({ workspaces: [] });
  await index.refresh();
  page.finish({ items: [row('old-instance', 40)], next: null });
  await older;
  assert.equal(index.get().groups[1].error, 'DENIED');
  assert.equal(index.get().groups[1].rows.length, 0);
  const started = pending(), waiting = pending();
  api.catalog = () => { started.finish(); return waiting.promise; };
  const open = index.refresh();
  await started.promise;
  index.clear();
  waiting.finish({ workspaces: [workspace] });
  await open;
  assert.deepEqual(index.get().groups, []);
  assert.equal(index.get().loading, false);
});

test('List failure clears that device only, failed discovery clears all, old discovery cannot overwrite', async () => {
  const { index, api } = fixture();
  await index.refresh();
  api.list = () => { throw { code: 'DENIED' }; };
  await index.more('desktop');
  assert.deepEqual(index.get().rows.map(r => r.peer.id), ['here', 'here']);
  const stale = pending();
  api.devices = () => stale.promise;
  const inFlight = index.refresh();
  api.devices = () => { throw { code: 'OFFLINE' }; };
  await index.refresh();
  stale.finish({ self: 'stale', peers: [], workspaces: [] });
  await inFlight;
  assert.equal(index.get().error, 'OFFLINE');
  assert.equal(index.get().devices, null);
  assert.deepEqual(index.get().rows, []);
});

test('Changing servers does not trigger unbounded catalog reads or cursor loops', async () => {
  const { devices, api, index, calls } = fixture();
  devices.peers = Array.from({ length: 12 }, (_, i) => peer('device-' + i));
  let active = 0, peak = 0;
  api.catalog = async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    --active;
    return { workspaces: [workspace] };
  };
  api.list = ({ target, after }) => {
    const cursor = target === 'device-0' ? 'fixed' : String(Number(after || 0) + 1);
    return { items: [row(cursor, 1)], next: cursor };
  };
  await index.refresh();
  assert.ok(peak <= 4);
  for (let i = 0; i < 14; i++) {
    await index.more('device-0');
    await index.more('device-1');
  }
  const pages = target => calls.filter(c => c.target === target && c.op === 'list').length;
  assert.equal(pages('device-0'), 2);
  assert.equal(pages('device-1'), 10);
  assert.equal(index.get().groups[1].next, null);
});

test('All-workspace catalogs enable one aggregate query per page and only listed workspaces are shown', async () => {
  const { api, calls, index, devices } = fixture();
  api.catalog = () => ({ all: true, workspaces: devices.workspaces });
  api.list = ({ after }) => after
    ? { items: [row('last', 7, 'alt'), row('first', 1), row('foreign', 99, 'missing')], next: null }
    : { items: [row('two', 3, 'alt'), row('first', 1)], next: 'first' };
  await index.refresh();
  await index.more('desktop');
  const request = { op: 'list', target: 'desktop', instance: 'desktop-1', all: true, page: true };
  assert.deepEqual(calls.filter(c => c.op === 'list'), [request, { ...request, after: 'first' }]);
  const group = index.get().groups[1];
  assert.deepEqual(group.rows.map(r => [r.id, r.workspaceName]), [['last', 'Other'], ['two', 'Other'], ['first', 'Main']]);
  assert.deepEqual(index.get().rows.map(r => r.updatedAt), [7, 4, 3, 1, 1]);
  assert.equal(group.next, null);
  api.catalog = () => ({ all: true, workspaces: [workspace] });
  await index.refresh();
  assert.deepEqual(index.get().groups[1].rows.map(r => r.id), ['first']);
  assert.equal(calls.at(-1).all, true);
});

test('An empty whole-machine catalog is valid and a missing or non-boolean flag cannot authorize aggregation', async () => {
  const { api, calls, index, devices } = fixture();
  api.catalog = () => ({ all: true, workspaces: [] });
  await index.refresh();
  const group = index.get().groups[1];
  assert.equal(group.error, null);
  assert.deepEqual(group.rows, []);
  assert.equal(group.next, null);
  for (const all of [undefined, false, 'true', 1]) {
    api.catalog = () => ({ all, workspaces: devices.workspaces });
    await index.refresh();
    assert.equal(index.get().groups[1].error, 'DENIED');
  }
  assert.equal(calls.filter(c => c.op === 'list').length, 0);
  api.catalog = () => ({ all: false, workspaces: [workspace] });
  await index.refresh();
  const [request] = calls.filter(c => c.op === 'list');
  assert.equal(request.workspaceId, 'work');
  assert.equal('all' in request, false);
});
