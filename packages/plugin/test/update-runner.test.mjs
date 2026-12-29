import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUpdateRunner } from '../src/update-runner.mjs';

const name = 'dsh-relay', from = '0.8.0-rc.5', to = '0.8.0-rc.10';
function setup(options = {}) {
  const bundle = { name, installed: true, enabled: true, availability: 'profile', version: from, update: 'registry', source: name + '@' + from };
  const agent = { id: 'a', status: 'idle', inbox: { nextTurn: [], nextStep: [] } };
  const calls = [];
  const result = { from, to, step: 'install', result: { changed: true, application: 'applied', stage: 'install', target: name } };
  const ctx = {
    agents: { list: () => [agent] }, jobs: { list: () => [] },
    waterfall: async (_, query, next) => next(),
    pluginManager: {
      listBundles: async () => [bundle],
      async updateBundle(...args) { calls.push(args); return result; },
    },
  };
  const runner = createUpdateRunner(ctx, { currentVersion: from, release: { version: to }, ...options });
  return { runner, ctx, agent, calls, bundle, result };
}

test('local registry release is pinned at creation and ignores caller overrides', async () => {
  const release = { version: to };
  const f = setup({ release });
  release.version = '9.9.9';
  assert.equal((await f.runner.inspect()).state, 'available');
  assert.equal(f.calls.length, 0);
  assert.equal((await f.runner.run({ spec: 'file:other', version: '1.0.0' })).state, 'applied');
  assert.deepEqual(f.calls[0].slice(0, 2), [name, to]);
  assert.equal(f.calls[0][2].spec, undefined);
  assert.ok(f.calls[0][2].requestId);
});

test('refuses unknown, mutable or local upgrades, and skips older and equal versions', async () => {
  for (const release of [null, {}, { version: 'latest' }, { version: '1.2.3;echo' }, { version: to, spec: 'file:test' }]) {
    const f = setup({ release });
    assert.equal((await f.runner.run()).state, 'unsupported');
    assert.equal(f.calls.length, 0);
  }
  for (const version of ['0.7.9', from, '0.8.0-rc.3']) {
    assert.equal((await setup({ release: { version } }).runner.run()).state, 'current');
  }
  for (const patch of [{ source: 'file:test.tgz' }, { update: undefined }, { version: '0.7.1' }, { installed: false }]) {
    const f = setup();
    Object.assign(f.bundle, patch);
    assert.equal((await f.runner.run()).state, 'unsupported');
    assert.equal(f.calls.length, 0);
  }
});

test('only same repository and directory pinned Git commits qualify', async () => {
  const source = 'github:example/repo#' + 'a'.repeat(40) + '&path:packages/plugin';
  const next = source.replace('a'.repeat(40), 'b'.repeat(40));
  for (const spec of [next, next.replace('example', 'other'), next.replace('plugin', 'xx'), next.replace('b'.repeat(40), 'main'), next + '&evil']) {
    const f = setup({ release: { version: to, spec } });
    Object.assign(f.bundle, { update: 'git', source });
    assert.equal((await f.runner.run()).state, spec === next ? 'applied' : 'unsupported');
    assert.equal(f.calls.length, Number(spec === next));
    if (f.calls.length) assert.equal(f.calls[0][2].spec, next);
  }
});

test('work arriving after inspection, schedules, queued prompts, missing services and jobs block installation', async () => {
  for (const change of [
    f => { f.agent.status = 'running'; }, f => f.agent.inbox.nextStep.push(1),
    f => { f.ctx.jobs.list = id => id ? [{ status: 'stopping' }] : []; },
    f => { f.ctx.jobs.list = id => !id ? [{ status: 'running' }] : []; },
    f => { f.ctx.waterfall = async () => [{ kind: 'schedule' }]; },
    f => { delete f.ctx.agents; },
  ]) {
    const f = setup();
    await f.runner.inspect();
    change(f);
    assert.equal((await f.runner.run()).state, 'busy');
    assert.equal(f.calls.length, 0);
  }
});

test('failed, cancelled, mismatched and restored installs never restart', async () => {
  for (const bad of [{ step: 'remove' }, { to: '1.0.0' }, { restore: {} }, { result: { application: 'failed' } }, { result: { application: 'cancelled' } }]) {
    let count = 0;
    const f = setup({ restart: async () => ++count });
    Object.assign(f.result, bad);
    assert.equal((await f.runner.run()).state, 'failed');
    assert.equal(count, 0);
  }
});

test('restart requires a successful install, explicit callback and second idle check', async () => {
  for (const mode of ['absent', 'busy', 'ok', 'declined']) {
    let called = 0;
    const f = setup({ restart: mode === 'absent' ? undefined : async () => { called++; return mode === 'ok'; } });
    f.result.result.application = 'restart-required';
    f.ctx.pluginManager.updateBundle = async () => {
      if (mode === 'busy') f.agent.status = 'running';
      return f.result;
    };
    assert.equal((await f.runner.run()).state, mode === 'ok' ? 'restarting' : 'restart-required');
    assert.equal(called, Number(['ok','declined'].includes(mode)));
  }
});

test('work starting during the async activity check also blocks the update', async () => {
  const f = setup();
  let started = false;
  f.ctx.waterfall = async () => { started = true; return []; };
  f.ctx.agents.list = () => started ? [f.agent, { ...f.agent, id: 'new', status: 'running' }] : [f.agent];
  assert.equal((await f.runner.run()).state, 'busy');
  assert.equal(f.calls.length, 0);
});

test('a failed restart handoff keeps the restart requirement visible', async () => {
  const f = setup({ restart: async () => { throw new Error('unavailable'); } });
  f.result.result.application = 'restart-required';
  assert.equal((await f.runner.run()).state, 'restart-required');
});
