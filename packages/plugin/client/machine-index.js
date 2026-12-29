// Only session metadata belongs in this index. Every route is scoped to the
// connection instance that supplied it, including when loading older pages.
const PARALLEL = 4;
const MAX_PAGES = 10;
const MAX_ROWS = 2000;
const latest = (a, b) => b.updatedAt - a.updatedAt;
const empty = () => ({ devices: null, groups: [], rows: [], loading: false, error: null });
const group = (peer, error = null) => ({ peer, workspaces: [], rows: [], next: null, loading: !error, error });
const failure = e => /^[A-Z_]{2,40}$/.test(e?.code) ? e.code : 'UNAVAILABLE';

export function createMachineIndex(call) {
  let state = empty(), epoch = 0, discovering = false;
  const listeners = new Set();
  const cursors = new Map();
  function publish(snapshot) {
    state = snapshot;
    for (const listener of listeners) listener();
  }
  function update(devices, groups) {
    publish({ devices, groups, rows: groups.flatMap(g => g.rows).sort(latest),
      loading: groups.some(g => g.loading), error: null });
  }
  function replace(item) {
    update(state.devices, state.groups.map(g => g.peer.id === item.peer.id ? item : g));
  }

  async function load(ticket, item, append) {
    const { peer } = item;
    const route = { target: peer.id, instance: peer.instance };
    const local = peer.id === state.devices.self;
    try {
      // A single workspace does not imply a grant to view the whole host.
      // Carry the negotiated scope alongside its cursor for subsequent pages.
      const catalog = append ? item : local ? state.devices : await call({ op: 'catalog', ...route });
      if (ticket !== epoch) return;
      const { workspaces } = catalog;
      const all = !local && catalog.all === true;
      if (!local && !all && (workspaces.length !== 1 || !workspaces[0].id)) {
        cursors.delete(peer.id);
        replace(group(peer, 'DENIED'));
        return;
      }
      const names = new Map(workspaces.filter(w => w?.id).map(w => [w.id, w.name || w.id]));
      if (all && !names.size) {
        cursors.delete(peer.id);
        replace({ ...group(peer), all, loading: false });
        return;
      }
      const request = local ? { op: 'localList' } : all
        ? { op: 'list', all: true } : { op: 'list', workspaceId: workspaces[0].id };
      const seen = new Set(append ? cursors.get(peer.id) : []);
      const rows = new Map(append ? item.rows.map(r => [r.id, r]) : []);
      let next = append ? item.next : null;
      // Re-read up to the old depth rather than retaining rows that may now
      // be archived or outside the granted workspace.
      const depth = Math.min(MAX_ROWS, item.rows.length);
      do {
        if (next) seen.add(next);
        const result = await call({ ...route, ...request, page: true, ...(next ? { after: next } : {}) });
        if (ticket !== epoch) return;
        const page = Array.isArray(result) ? { items: result } : result;
        for (const entry of page.items) {
          const { id, workspaceId, title, updatedAt } = entry;
          if (!id || rows.has(id) || !names.has(workspaceId)) continue;
          rows.set(id, { id, workspaceId, title, updatedAt, peer, workspaceName: names.get(workspaceId) });
          if (rows.size >= MAX_ROWS) break;
        }
        next = typeof page.next === 'string' && page.next && !seen.has(page.next) &&
          seen.size + 1 < MAX_PAGES && rows.size < MAX_ROWS ? page.next : null;
      } while (!append && next && rows.size < depth);
      cursors.set(peer.id, seen);
      replace({ peer, workspaces, ...(all ? { all } : {}), rows: [...rows.values()].sort(latest), next, loading: false, error: null });
    } catch (e) {
      if (ticket !== epoch) return;
      cursors.delete(peer.id);
      replace(group(peer, failure(e)));
    }
  }

  async function refresh() {
    const ticket = ++epoch;
    discovering = true;
    publish({ ...state, loading: true, error: null });
    try {
      const devices = await call({ op: 'devices' });
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      const sameSource = devices.self === state.devices?.self && devices.instance === state.devices?.instance;
      const old = new Map(sameSource ? state.groups.map(g => [g.peer.id, g]) : []);
      const groups = devices.peers.map(peer => {
        if (!peer.online) return group(peer, 'OFFLINE');
        if (!peer.capable || !peer.instance) return group(peer, 'UNAVAILABLE');
        if (!peer.local && peer.mutual===false) return group(peer,'DENIED');
        const previous = old.get(peer.id);
        return previous && previous.peer.instance === peer.instance
          ? { ...previous, peer, error: null, loading: true } : group(peer);
      });
      update(devices, groups);
      const pending = groups.filter(g => g.loading);
      async function worker() {
        while (ticket === epoch && pending.length) await load(ticket, pending.shift(), false);
      }
      await Promise.all(Array.from({ length: Math.min(PARALLEL, pending.length) }, worker));
    } catch (e) {
      if (ticket !== epoch) return;
      discovering = false;
      cursors.clear();
      publish({ ...empty(), error: failure(e) });
    }
  }
  async function more(id) {
    const item = state.groups.find(g => g.peer.id === id);
    if (discovering || !item?.next || item.loading) return;
    const ticket = epoch;
    replace({ ...item, loading: true });
    await load(ticket, item, true);
  }
  function clear() {
    epoch++;
    discovering = false;
    cursors.clear();
    publish(empty());
  }
  return { get: () => state, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    refresh, more, clear };
}
