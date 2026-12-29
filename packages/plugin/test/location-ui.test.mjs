// P2 客户端半：工作位置选择器的 slot 注册与文案契约
//
// 直接加载**构建产物** client/client.js（DSH 插件真正吃的那份），用假的
// React / cordis ctx 驱动 apply()，断言：
//   1. 注册了哪些 slot（name / id / order）——含页面级指示的 fallback 链；
//   2. 菜单三段式的文案键（当前 / 此计算机 / 远程 / 切换提示）；
//   3. 跳转 URL 是 /_/?pick=<id>（浏览器级改道，不是会话迁移）；
//   4. 未启用 relay（self 为空）→ 选择器与指示都不渲染。
//
// 零新 externals 的证据：构建产物里 require 的包名集合。
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = join(here, '..', 'client');
const bundlePath = join(clientDir, 'client.js');

// ---------- 假 React：够跑 h() 与 hooks 的最小实现 ----------

/** 假 React：createElement 返回一个可序列化的描述对象。 */
function makeReact() {
  const React = {
    createElement(type, props, ...children) {
      if (typeof type === 'function') {
        // 函数组件：就地调用（hook 在这里被替换成同步实现）
        return type({ ...(props ?? {}), children });
      }
      return { type, props: props ?? {}, children };
    },
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    useState: (v) => [v, () => {}],
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
    Fragment: 'Fragment',
  };
  return React;
}

/** 假 cordis ctx：记录 inject/register 的调用。 */
function makeCtx({ status, peers, self }) {
  const registrations = [];
  const injections = [];
  const locale = {
    register: () => () => {},
    bind: () => fakeT,
  };
  const slots = {
    inject(key, cb) { injections.push(key); return cb(); },
    register(options, component) { registrations.push({ ...options, component }); return () => {}; },
  };
  const ctx = {
    locale,
    slots,
    connection: {
      isLoopback: false,
      rpc: {
        call: async () => ({ ok: true, value: { ...status, peers, self } }),
      },
    },
    effect(fn) { fn(); return () => {}; },
  };
  return { ctx, registrations, injections };
}

/** 加载构建产物（它走 window.__ModuleLoader__.load）。 */
async function loadBundle(react = makeReact(), runtime = {}) {
  const src = readFileSync(bundlePath, 'utf8');
  let exported = null;
  const fakeWindow = {
    ...runtime,
    __ModuleLoader__: {
      load({ id, factory }) {
        const module = { exports: {} };
        const require = (name) => {
          if (name === 'react') return react;
          if (name === 'react-dom') return { createPortal: n => n };
          throw new Error(`unexpected require("${name}") — 构建产物引入了新的 external`);
        };
        exported = factory(require);
        return Promise.resolve(exported);
      },
    },
  };
  const originalWindow = globalThis.window;
  globalThis.window = fakeWindow;
  try {
    // eslint-disable-next-line no-new-func -- 直接执行构建产物（它是可信的自有代码）
    new Function('window', 'document', src)(fakeWindow, fakeWindow.document);
  } finally {
    globalThis.window = originalWindow;
  }
  return exported;
}

/**
 * 渲染一个已注册的组件（假 React 下函数组件就地调用），返回可 JSON 化的树。
 * @param {Function} component 注册进 slot 的组件
 * @returns {object|null} 渲染结果；组件早退时为 null
 */
function renderComponent(component, t = fakeT) {
  const tree = makeReact().createElement(component, { t });
  return tree === undefined ? null : tree;
}

/** 与 makeCtx 里 bind 同一套字典。 */
const DICT = {
  locationTitle: '工作位置',
  switchHint: '切换会重新载入页面并断开当前连接，未发送的草稿会丢失',
  thisComputer: '此计算机',
  remoteHint: '远程',
  currentVia: '当前：{name}（你正在通过中继访问它）',
  originBadge: '你正在访问 {name}（经 dsh-relay 中继）',
  offlineBadge: '离线',
};

/** 假 translate：回显字典并替换 {name}。 */
function fakeT(key, params) {
  const dict = DICT[key] ?? key;
  if (!params) return dict;
  return dict.replace(/\{(\w+)\}/g, (m, n) => (n in params ? String(params[n]) : m));
}

// Exercise the built picker through the registered slots, including the actual row handler.
async function picker(t, {
  page = 'dsh-app://app/',
  relayUrl = 'https://relay.example:8443/_/?pick=alpha',
  desk = false,
  draft = '',
  confirm = false,
  failOpen = false,
} = {}) {
  const assigned = [], opened = [], prompts = [], errors = [];
  const runtime = {
    location: { origin: new URL(page).origin, assign: url => assigned.push(new URL(url, page).href) },
    open(...args) {
      if (failOpen) throw new Error('Cannot open');
      opened.push(args);
      return null; // Electron hands off the link and denies a child window.
    },
    confirm(message) { prompts.push(message); return confirm; },
    alert(message) { errors.push(message); },
    document: { querySelector: () => ({ textContent: draft }) },
  };
  const bundle = await loadBundle(makeReact(), runtime);
  const id = 'beta & +#';
  const status = { relayUrl, sessionDevices: desk ? [id] : null };
  const { ctx, registrations } = makeCtx({
    status, self: 'alpha', peers: [{ id, online: true }, { id: 'offline', online: false }],
  });
  let zh;
  ctx.locale.register = (_, dictionaries) => { zh = dictionaries.zh; };
  ctx.effect = fn => {
    const dispose = fn();
    if (typeof dispose === 'function') t.after(dispose);
  };
  bundle.apply(ctx);
  await new Promise(resolve => setImmediate(resolve));
  const tr = (key, params) => zh[key].replace('{name}', params?.name ?? '');
  const render = id => renderComponent(registrations.find(item => item.id === id).component, tr);
  const chip = render('dsh-relay.location').children[0];
  chip.props.onClick({});
  const panel = render('dsh-relay.location-panel');
  const row = key => panel.children.flat().find(n => n?.props?.['data-dsh-relay-location-row'] === key).props;
  return { assigned, opened, prompts, errors, remote: row(id), offline: row('offline'), panel,
    badge: render('dsh-relay.origin'), chip };
}

const target = 'https://relay.example:8443/_/?pick=beta%20%26%20%2B%23';

test('capable peers open in the session desk without browser navigation or losing drafts', async t => {
  const p = await picker(t, {desk:true,page:'https://relay.example:8443/',draft:'keep this'});
  p.remote.onClick();
  assert.deepEqual(p.assigned, []);
  assert.deepEqual(p.opened, []);
  assert.deepEqual(p.prompts, []);
  assert.match(JSON.stringify(p.panel), /多端会话/);
  assert.equal(p.remote['data-session-device'], 'true');
});

test('desktop opens the selected peer externally without navigating the app', async t => {
  const p = await picker(t);
  p.remote.onClick();
  assert.deepEqual(p.assigned, []);
  assert.deepEqual(p.opened, [[target, '_blank', 'noopener,noreferrer']]);
  assert.deepEqual(p.errors, []);
  assert.equal(p.badge, null);
  assert.equal(p.chip.props.title, '当前：alpha');
  assert.match(JSON.stringify(p.panel), /在浏览器中打开目标机器/);
});

test('direct Web keeps drafts, removes stale query and fragment and ignores offline peers', async t => {
  const p = await picker(t, { page: 'http://localhost:5000/', draft: 'draft',
    relayUrl: 'https://relay.example:8443/_/?pick=other&old=1#old' });
  assert.equal(p.offline.disabled, true);
  p.offline.onClick();
  assert.deepEqual(p.opened, []);
  p.remote.onClick();
  assert.deepEqual(p.prompts, []);
  assert.deepEqual(p.assigned, []);
  assert.equal(p.opened[0]?.[0], target);
});

test('a different Web origin does not assert a direct connection or replace the page', async t => {
  const p = await picker(t, { page: 'https://alias.example/' });
  assert.equal(p.chip.props.title, '当前：alpha');
  p.remote.onClick();
  assert.deepEqual(p.assigned, []);
  assert.equal(p.opened[0][0], target);
});

test('relay Web confirms drafts before same-origin navigation', async t => {
  for (const confirm of [false, true]) {
    const p = await picker(t, { page: 'https://relay.example:8443/', draft: 'draft', confirm });
    p.remote.onClick();
    assert.ok(p.badge);
    assert.deepEqual(p.prompts, [DICT.switchHint]);
    assert.deepEqual(p.assigned, confirm ? [target] : []);
    assert.deepEqual(p.opened, []);
  }
});

test('missing or invalid relay address cannot navigate a local window', async t => {
  for (const relayUrl of [null, 'bad', 'file:///tmp/', 'javascript:void(0)', 'https://user@relay.example/']) {
    const p = await picker(t, { relayUrl });
    assert.equal(p.remote.disabled, true);
    p.remote.onClick();
    assert.deepEqual([p.assigned, p.opened], [[], []]);
    assert.match(JSON.stringify(p.panel), /中继地址不可用/);
  }
});

test('external open errors never redirect the current window', async t => {
  const p = await picker(t, { failOpen: true });
  p.remote.onClick();
  assert.deepEqual(p.assigned, []);
  assert.match(p.errors[0], /无法打开浏览器/);
});

describe('P2 客户端半：构建产物 + slot 注册', () => {
  let bundle;
  before(async () => { bundle = await loadBundle(makeReact(), { location: { origin: 'https://relay.example' } }); });

  test('构建产物导出 apply / name / inject', () => {
    assert.equal(typeof bundle.apply, 'function');
    assert.equal(bundle.name, 'dsh-relay');
    assert.ok(Array.isArray(bundle.inject));
  });

  test('构建产物只使用宿主的 React 和 React DOM', () => {
    const src = readFileSync(bundlePath, 'utf8');
    const requires = [...src.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(requires)], ['react', 'react-dom'], `构建产物 require 了新包：${requires.join(', ')}`);
  });

  test('注册了工作位置选择器（hero.options）与菜单面板（shell.overlay）', () => {
    const { ctx, registrations } = makeCtx({ status: {}, peers: [], self: 'alpha' });
    bundle.apply(ctx);
    const hero = registrations.find((r) => r.name === 'conversation.hero.options');
    assert.ok(hero, '应注册 conversation.hero.options');
    assert.equal(hero.id, 'dsh-relay.location');
    assert.equal(hero.order, 100);
    assert.equal(hero.locale, 'dsh-relay');

    const panel = registrations.find((r) => r.name === 'shell.overlay');
    assert.ok(panel, '应注册 shell.overlay');
    assert.equal(panel.id, 'dsh-relay.location-panel');
  });

  test('页面级指示优先 conversation.header.leading，被占时退 session.header.actions', () => {
    // 正常情况：header.leading 注册成功
    const first = makeCtx({ status: {}, peers: [], self: 'alpha' });
    bundle.apply(first.ctx);
    const leading = first.registrations.find((r) => r.name === 'conversation.header.leading');
    assert.ok(leading, '应注册 conversation.header.leading');
    assert.equal(leading.id, 'dsh-relay.origin');

    // 被占的情况：register 对该 slot 抛错 → 应退到 session.header.actions
    const second = makeCtx({ status: {}, peers: [], self: 'alpha' });
    const originalRegister = second.ctx.slots.register;
    second.ctx.slots.register = (options, component) => {
      if (options.name === 'conversation.header.leading') throw new Error('single slot already has a registration');
      return originalRegister(options, component);
    };
    bundle.apply(second.ctx);
    const actions = second.registrations.find((r) => r.name === 'conversation.session.header.actions');
    assert.ok(actions, 'leading 被占时应退到 conversation.session.header.actions');
    assert.equal(actions.id, 'dsh-relay.origin');
    assert.equal(actions.order, -10);
  });

  test('跳转 URL 是 /_/?pick=<id>（浏览器级改道，不是会话迁移）', () => {
    const src = readFileSync(bundlePath, 'utf8');
    assert.ok(src.includes('/_/?pick='), '应按服务端入口页协议拼 /_/?pick=');
    // 严禁出现「会话将在该机器创建」这类误导文案
    for (const forbidden of ['将在该机器创建', 'will be created on', 'session will run on']) {
      assert.ok(!src.includes(forbidden), `出现了误导文案：${forbidden}`);
    }
  });

  test('菜单三段式文案键齐全：当前 / 此计算机 / 远程 / 离线 / 切换提示', () => {
    const src = readFileSync(bundlePath, 'utf8');
    for (const key of ['currentVia', 'thisComputer', 'remoteHint', 'offlineBadge', 'switchHint', 'originBadge', 'locationTitle']) {
      assert.ok(src.includes(key), `构建产物缺少文案键：${key}`);
    }
  });

  test('未启用 relay（self 为空）→ 选择器与页面级指示都不渲染', async () => {
    const { ctx } = makeCtx({ status: {}, peers: [], self: null });
    bundle.apply(ctx);
    // 等轮询把 status 灌进 store
    await new Promise((r) => setTimeout(r, 50));
    // 直接渲染组件：entries.hasRelay=false → 两个组件都返回 null（不渲染任何 DOM）
    const { ctx: ctx2, registrations } = makeCtx({ status: {}, peers: [], self: null });
    bundle.apply(ctx2);
    await new Promise((r) => setTimeout(r, 50));
    const chip = registrations.find((r) => r.name === 'conversation.hero.options');
    const badge = registrations.find((r) => r.name === 'conversation.header.leading');
    assert.ok(chip && badge, '两个组件都应已注册');
    assert.equal(renderComponent(chip.component), null, 'self 为空 → chip 不渲染');
    assert.equal(renderComponent(badge.component), null, 'self 为空 → 页面级指示不渲染');
  });

  test('启用 relay（self 有值）→ chip 与页面级指示渲染出机器名', async () => {
    const { ctx, registrations } = makeCtx({
      status: { relayUrl: 'https://relay.example' },
      peers: [
        { id: 'alpha', name: '我的台式机', hostname: 'pc', os: 'darwin arm64', online: true },
        { id: 'beta', name: '笔记本', hostname: 'lap', os: 'linux', online: false },
      ],
      self: 'alpha',
    });
    bundle.apply(ctx);
    await new Promise((r) => setTimeout(r, 50));
    const chip = registrations.find((r) => r.name === 'conversation.hero.options');
    const badge = registrations.find((r) => r.name === 'conversation.header.leading');
    const chipTree = renderComponent(chip.component);
    const badgeTree = renderComponent(badge.component);
    assert.ok(chipTree, '启用 relay 时 chip 应渲染');
    assert.ok(badgeTree, '启用 relay 时页面级指示应渲染');
    const chipText = JSON.stringify(chipTree);
    const badgeText = JSON.stringify(badgeTree);
    assert.ok(chipText.includes('我的台式机'), `chip 应显示当前机器名：${chipText}`);
    assert.ok(badgeText.includes('你正在访问 我的台式机'), `指示应说明正在访问哪台：${badgeText}`);
  });

  test('菜单面板：relay 未启用时不渲染（不会变成点不动的孤儿面板）', async () => {
    const { ctx, registrations } = makeCtx({ status: {}, peers: [], self: null });
    bundle.apply(ctx);
    await new Promise((r) => setTimeout(r, 50));
    const panel = registrations.find((r) => r.name === 'shell.overlay');
    assert.ok(panel, '应注册 shell.overlay');
    // 未启用 relay → entries.hasRelay=false → 面板早退返回 null
    assert.equal(renderComponent(panel.component), null, 'relay 未启用时面板不应渲染');
  });
});

test('settings bundle uses the provisioned Relay URL and displays a pending fingerprint', async () => {
  const url = 'https://relay.example:8443';
  const status = { mode: 'relay', lanEnabled: false, relayConfig: { url, tokenSet: false, customCa: true } };
  const react = makeReact();
  let first = true;
  react.useState = initial => {
    const value = first ? status : initial;
    first = false;
    return [value, () => {}];
  };
  const bundle = await loadBundle(react);
  const { ctx, registrations } = makeCtx({ status, peers: [], self: null });
  bundle.apply(ctx);
  assert.equal(ctx.connection.isLoopback, false);
  const settings = registrations.find(s => s.name === 'settings.section');
  const requests = [];
  const rpcCall = async (method, body) => { requests.push({ method, body }); return { ok: true, value: status }; };
  const render = () => {
    first = true;
    const nodes = [];
    function visit(node) {
      if (node?.type) { nodes.push(node); node.children.flat().forEach(visit); }
    }
    visit(settings.component({ rpcCall, t: fakeT }));
    return nodes;
  };
  const start = render();
  const field = start.find(node => node.type === 'input' && node.props.value === url);
  assert.equal(field.props.readOnly, true);
  const submit = start.find(node => node.children.includes('enrollBtn'));
  assert.equal(submit.props.disabled, false);
  submit.props.onClick();
  assert.deepEqual(requests[0], { method: 'relay.enroll', body: { url, code: '' } });
  const fingerprint = '0123456789abcdef'.repeat(4);
  status.enroll = { phase: 'pending', detail: 'waiting', fingerprint };
  const pending = render();
  assert.ok(pending.some(node => node.type === 'code' && node.children.includes(fingerprint)));
  assert.ok(!pending.some(node => node.children.includes('enrollBtn')));
  assert.ok(!pending.some(node => node.children.includes('● modeActive')));
  assert.ok(pending.some(node => node.children.includes('enrollPending')));
  assert.ok(!pending.some(node => node.type === 'input' && node.props.placeholder === 'enrollCodePh'));
  assert.ok(pending.some(node => node.children.includes('cancelEnroll')));
  assert.doesNotMatch(readFileSync(bundlePath, 'utf8'), /caFile|relayCaFile/);
});

test('native host keeps New Session and opens a main slot without a session dialog',async t=>{
  const bundle=await loadBundle();
  const {ctx,registrations}=makeCtx({status:{relayUrl:'https://relay.example',sessionDevices:['a']},peers:[{id:'a',online:true}],self:'a'});
  const panels=[];
  ctx.layout={selectPanel:key=>panels.push(key)};
  ctx.effect=cb=>{const off=cb(); if(typeof off==='function')t.after(off);};
  bundle.apply(ctx);
  await new Promise(resolve=>setImmediate(resolve));
  const sidebar=registrations.find(r=>r.name==='sidebar.workspaces.header.action');
  assert.ok(sidebar);
  const main=registrations.find(r=>r.name==='main'&&r.key==='dsh-relay.sessions');
  assert.ok(main);
  assert.ok(!registrations.some(r=>r.name==='shell.overlay'&&r.id==='dsh-relay.desk'));
  assert.ok(!registrations.some(r=>r.name==='sidebar.session.action'));
  const row=sidebar.component({busy:false});
  function find(node,check){
    if(!node||typeof node!=='object')return;
    if(check(node))return node;
    for (const n of (node.children||[]).flat()){const f=find(n,check);if(f)return f;}
  }

  const icon=find(row,n=>n.props?.['data-dsh-device-icon']!==undefined);
  assert.ok(icon?.props['aria-label']);
  icon.props.onClick();
  assert.deepEqual(panels,[main.key]);
  const page=main.component({});
  assert.ok(!find(page,n=>n.type==='dialog'));
  find(page,n=>n.props?.className==='rdClose').props.onClick();
  assert.deepEqual(panels,[main.key,null]);
});

test('chat bubbles inherit the DSH dark theme even when the browser prefers light',()=>{
  const source=readFileSync(bundlePath,'utf8');
  assert.match(source,/body\[data-ds-dark-theme\] :is\(\[data-dsh-session-desk\]/);
  assert.match(source,/\.rdMine>div\{[^}]*background:var\(--rd-bg\)/);
});
