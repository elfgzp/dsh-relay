import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionHost } from '../src/session-host.mjs';

// Host contracts from DSH 0.4.0-rc.1, not browser-side ctx.remote calls.
function summary(sessionId, overrides = {}) {
  return {
    sessionId, cwd: '/local-only', agentAvailable: false, formatStatus: 'current',
    running: false, blank: false, updatedAt: 123,
    projections: { kind: 'cached', values: { title: { title: 'Saved', messageSeqs: [5] } } },
    ...overrides,
  };
}

function record(role, text, kind = role === 'user' ? 'user' : 'model', extra = {}) {
  const message = { role, source: { kind }, content: [{ type: 'text', text }] };
  const data = role === 'assistant' ? { turn: 1, step: 1, message, stream: [] } : message;
  return { type: 'event', event: { surfaceOp: 'append', type: role + '/message', data, ...extra } };
}

function fixture() {
  const calls = [];
  const workspaces = [
    { id: 'ws', title: 'Workspace', sessionIds: ['cold', 'live'], defaultEnvironmentId: 'not-public' },
    { id: 'other', title: 'Other', sessionIds: ['elsewhere'] },
  ];
  const items = [
    summary('live', { running: true, agentAvailable: true, projections: undefined, updatedAt: 456 }),
    summary('cold'), summary('elsewhere'),
  ];
  const records = [record('user', 'hello'), record('assistant', 'world')];
  const registry = { list: () => workspaces, archivedSessionIds: [] };
  const controller = {
    async list(request, signal) {
      assert.deepEqual(request, {});
      signal.throwIfAborted();
      return { items };
    },
    async events(request, signal) {
      signal.throwIfAborted();
      calls.push(['events', request]);
      return { cursor: records.length - 1, records, hasMore: false };
    },
    async create(request) {
      calls.push(['create', request]);
      workspaces[0].sessionIds.unshift('created');
      items.unshift(summary('created', { blank: true, projections: undefined, agentAvailable: true }));
      return { sessionId: 'created', agentPreset: 'internal' };
    },
    async prompt(request, signal) {
      signal.throwIfAborted();
      calls.push(['prompt', request]);
      return { accepted: true };
    },
    cancel(request) {
      calls.push(['cancel', request]);
      return { accepted: true };
    },
  };
  const ctx = { workspaceRegistry: registry, sessionController: controller };
  return { host: createSessionHost(ctx), ctx, registry, controller, workspaces, items, records, calls };
}

const target = { workspaceId: 'ws', sessionId: 'cold' };
const error = code => ({ code });

test('revocation during catalog lookup prevents a late write or cancellation', async () => {
  for (const op of ['send', 'cancel']) {
    const {host,calls,controller} = fixture();
    let live = true;
    const list = controller.list;
    controller.list = async (...args) => { live = false; return list(...args); };
    await assert.rejects(host[op]({...target,text:'ignore me',authorized:()=>live}), error('DENIED'));
    assert.equal(calls.length,0);
  }
});

test('availability is dynamic and incomplete host contracts fail closed', async () => {
  const { host, ctx, controller } = fixture();
  assert.equal(host.available(), true);
  delete ctx.sessionController;
  assert.equal(host.available(), false);
  await assert.rejects(host.list(), error('HOST_UNAVAILABLE'));
  ctx.sessionController = controller;
  delete controller.events;
  assert.equal(host.available(), false);
});

test('list only exposes ordinary registered, unarchived sessions and safe workspace metadata', async () => {
  const { host, registry, workspaces, items } = fixture();
  for (const overrides of [
    { origin: 'subagent' }, { origin: 'side' }, { parentSessionId: 'parent' },
    { origin: 'system' }, { hidden: true }, { private: true }, { blank: true },
    { cwd: undefined }, { formatStatus: 'migration-required' }, { projections: { values: { subagent: {} } } },
  ]) {
    const id = 'hidden-' + items.length;
    workspaces[0].sessionIds.push(id);
    items.push(summary(id, overrides));
  }
  registry.archivedSessionIds.push('live');
  items.push(summary('unregistered'));
  assert.deepEqual(await host.workspaces(), [{ id: 'ws', name: 'Workspace' }, { id: 'other', name: 'Other' }]);
  assert.deepEqual(await host.list({ workspaceId: 'ws' }), [
    { id: 'cold', title: 'Saved', workspaceId: 'ws', updatedAt: 123 },
  ]);
  assert.deepEqual((await host.list()).map(x => x.id), ['cold', 'elsewhere']);
  await assert.rejects(host.list({ workspaceId: 'missing' }), error('WORKSPACE_NOT_FOUND'));
});

test('creation is scoped to an existing workspace, never a supplied cwd, preset or session id', async () => {
  const { host, calls } = fixture();
  await assert.rejects(host.create({ workspaceId: '/local-only' }), error('WORKSPACE_NOT_FOUND'));
  const result = await host.create({ ...target, cwd: '/unregistered', agentPreset: 'other' });
  assert.deepEqual(calls, [['create', { workspaceId: 'ws' }]]);
  assert.deepEqual(Object.keys(result).sort(), ['id', 'title', 'workspaceId']);
  assert.equal(result.id, 'created');
  assert.equal(result.workspaceId, 'ws');
  assert.ok((await host.list()).some(x => x.id === 'created'));
  assert.deepEqual(await host.send({ workspaceId: 'ws', sessionId: 'created', text: 'hi' }), { ok: true });
});

test('every read, send and cancel rechecks authoritative scope and visibility', async () => {
  const { host, registry, calls, items, workspaces } = fixture();
  await host.list();
  registry.archivedSessionIds.push('live');
  items.push(summary('child', { origin: 'subagent' }));
  workspaces[0].sessionIds.push('child');
  for (const method of ['read', 'send', 'cancel']) {
    for (const sessionId of ['elsewhere', 'missing', 'child', 'live']) {
      await assert.rejects(host[method]({ ...target, sessionId, text: 'hi' }), error('SESSION_NOT_FOUND'));
    }
    await assert.rejects(host[method]({ sessionId: 'cold', text: 'hi' }), error('WORKSPACE_NOT_FOUND'));
  }
  workspaces[0].sessionIds = [];
  await assert.rejects(host.read(target), error('SESSION_NOT_FOUND'));
  assert.deepEqual(calls, []);
});

test('header-only delegation and late archive changes cannot expose content', async () => {
  const { host, controller, registry, workspaces } = fixture();
  workspaces[0].getSessionHeaders = () => [
    { id: 'cold', delegationDepth: 1 }, { id: 'live', delegationDepth: 0 },
  ];
  await assert.rejects(host.read(target), error('SESSION_NOT_FOUND'));
  controller.events = async () => {
    registry.archivedSessionIds.push('live');
    return { records: [record('user', 'not for the caller')] };
  };
  await assert.rejects(host.read({ ...target, sessionId: 'live' }), error('SESSION_NOT_FOUND'));
});

test('events read live and cold sessions without activation, projecting only visible append text', async () => {
  const { host, records, calls } = fixture();
  records[1].event.data.message.content.unshift({ type: 'reasoning', text: 'private' }, { type: 'tool-call', text: 'private' });
  records[1].event.data.message.content.push({ type: 'text', text: '!' });
  records.push(
    record('user', 'private', 'runtime-context'), record('user', 'private', 'skill-catalog'),
    record('user', 'private', 'user', { surfaceOp: { op: 'replace' } }),
    record('assistant', 'private', 'system'), record('system', 'private'),
    { type: 'event', event: { type: 'tool/result', data: { text: 'private' } } },
  );
  for (const sessionId of ['live', 'cold']) {
    const result = await host.read({ ...target, sessionId });
    assert.equal(result.id, sessionId);
    assert.equal(result.busy, sessionId === 'live');
    assert.deepEqual(result.messages, [{ role: 'user', text: 'hello' }, { role: 'assistant', text: 'world!' }]);
    assert.equal(calls.at(-1)[0], 'events');
    const { address, maxMessages } = calls.at(-1)[1];
    assert.deepEqual(address, { kind: 'session', sessionId });
    assert.ok(maxMessages > 0 && maxMessages <= 256);
  }
});

test('bounded history keeps latest replies, limits text, and marks clipping', async () => {
  const { host, records } = fixture();
  records.push(record('assistant', 'x'.repeat(200000)), record('user', 'newest'));
  const { messages, truncated } = await host.read(target);
  assert.equal(truncated, true);
  assert.ok(messages.reduce((n, m) => n + m.text.length, 0) <= 32768);
  assert.equal(messages.at(-1).text, 'newest');
});

test('send uses a fresh queue request, cancel uses the authorized session id only', async () => {
  const { host, calls } = fixture();
  for (const text of [null, 42, '', ' \n ', 'x'.repeat(32769)]) {
    await assert.rejects(host.send({ ...target, text }), error('INVALID_TEXT'));
  }
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await host.send({ ...target, mode: 'steer', text: ' hello ' }), { ok: true });
    const [method, { requestId, ...request }] = calls[i];
    assert.equal(method, 'prompt');
    assert.match(requestId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(request, { sessionId: 'cold', mode: 'queue', content: [{ type: 'text', text: ' hello ' }] });
  }
  assert.notEqual(calls[0][1].requestId, calls[1][1].requestId);
  assert.deepEqual(await host.cancel({ workspaceId: 'ws', sessionId: 'live' }), { ok: true });
  assert.deepEqual(calls[2], ['cancel', { sessionId: 'live' }]);
});

test('backend failures and negative receipts do not return raw local details or false success', async () => {
  const { host, controller } = fixture();
  controller.events = async () => { throw Object.assign(new Error('local-only'), { code: 'INTERNAL' }); };
  await assert.rejects(host.read(target), e => e.code === 'HOST_ERROR' && !String(e).includes('local-only'));
  controller.prompt = async () => ({ accepted: false });
  await assert.rejects(host.send({ ...target, text: 'x' }), error('HOST_ERROR'));
  controller.cancel = () => { throw new DOMException('local-only', 'TimeoutError'); };
  await assert.rejects(host.cancel(target), error('HOST_TIMEOUT'));
});

test('rc.1 summary title is a string or null for both cached and sequenced data', async () => {
  const {host,items}=fixture();
  items[0].projections={kind:'sequenced',asOfSeq:5,values:{title:'Live title'}};
  items[1].projections={kind:'cached',asOfSeq:8,values:{title:'Cached title'}};
  items[2].projections={kind:'cached',asOfSeq:1,values:{title:null}};
  assert.deepEqual((await host.list()).map(r=>r.title),['Live title','Cached title','未命名会话']);
  assert.equal((await host.read(target)).title,'Cached title');
});
