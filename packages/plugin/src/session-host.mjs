import { randomUUID } from 'node:crypto';

// DSH Host-only adapter. Caller authenticates the peer and authorizes its workspace.
const TEXT_LIMIT = 32_768;
const HISTORY_LIMIT = 60;
const NEW_TITLE = '新会话';

class HostError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function visible(item, created) {
  // DSH 0.4.0 SessionSummary: ordinary sessions omit origin. A warm agent is
  // not required; cold sessions have the same controller API.
  return !!item.cwd && !item.parentSessionId && item.origin == null
    && !item.hidden && !item.private && !item.system && item.visibility == null
    && !item.projections?.values?.subagent
    && (item.formatStatus == null || item.formatStatus === 'current')
    && (!item.blank || created.has(item.sessionId));
}

function members(ws) {
  // SessionSummary omits delegationDepth; rc.1 indexes headers without disk I/O.
  if (typeof ws.getSessionHeaders !== 'function') return ws.sessionIds;
  return ws.getSessionHeaders().filter(header => !header.parentSession && !header.origin
    && !header.delegationDepth && !header.isSeeded).map(header => header.id);
}

function metadata(item, workspaceId) {
  // SessionController.list exposes a string, unlike the internal title snapshot.
  const value = item.projections?.values?.title;
  const title = typeof value === 'string' ? value : value?.title;
  return {
    id: item.sessionId,
    title: typeof title === 'string' && title.trim() ? title.slice(0, 160) : item.blank ? NEW_TITLE : '未命名会话',
    workspaceId,
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
  };
}

// SessionController.events returns chronological { type: 'event', event } records.
// Only append-origin messages form the UI transcript. Model context rewrites,
// injected user-role context, reasoning, raw streams and tool I/O stay local.
function transcript(page) {
  const messages = [];
  let remaining = TEXT_LIMIT;
  let truncated = !!page.hasMore;
  for (let i = page.records.length - 1; i >= 0; --i) {
    const record = page.records[i];
    const event = record?.type === 'event' && record.event;
    if (event?.surfaceOp !== 'append') continue;
    const user = event.type === 'user/message';
    if (!user && event.type !== 'assistant/message') continue;
    const message = user ? event.data : event.data?.message;
    if (message?.role !== (user ? 'user' : 'assistant') ||
        message.source?.kind !== (user ? 'user' : 'model') || !Array.isArray(message.content)) continue;
    const parts = message.content.filter(part => part?.type === 'text' && typeof part.text === 'string');
    if (!parts.length) continue;
    if (!remaining || messages.length === HISTORY_LIMIT) {
      truncated = true;
      break;
    }
    let text = '';
    for (const part of parts) {
      if (part.text.length > remaining - text.length) {
        text += part.text.slice(0, remaining - text.length);
        truncated = true;
        break;
      }
      text += part.text;
    }
    if (text.trim()) {
      messages.push({ role: message.role, text });
      remaining -= text.length;
    }
  }
  return { messages: messages.reverse(), truncated };
}

export function createSessionHost(ctx) {
  // Unsent local drafts are not relay sessions. Remember only the blank sessions
  // created through this instance until they acquire a turn.
  const created = new Set();

  function available() {
    try {
      const controller = ctx.sessionController;
      return typeof ctx.workspaceRegistry?.list === 'function'
        && ['list', 'create', 'events', 'prompt', 'cancel'].every(k => typeof controller?.[k] === 'function');
    } catch {
      return false;
    }
  }

  async function run(action) {
    if (!available()) throw new HostError('HOST_UNAVAILABLE');
    try {
      return await action(ctx.sessionController, ctx.workspaceRegistry, AbortSignal.timeout(15_000));
    } catch (e) {
      if (e instanceof HostError) throw e;
      // Never include local paths, model configuration, or arbitrary service errors.
      throw new HostError(e?.name === 'TimeoutError' ? 'HOST_TIMEOUT' : 'HOST_ERROR');
    }
  }

  function workspace(registry, id) {
    const selected = typeof id === 'string' && id && registry.list().find(ws => ws.id === id);
    if (!selected) throw new HostError('WORKSPACE_NOT_FOUND');
    return selected;
  }

  async function catalog(controller, registry, signal, workspaceId) {
    if (workspaceId !== undefined) workspace(registry, workspaceId);
    const { items } = await controller.list({}, signal);
    const workspaces = workspaceId === undefined ? registry.list() : [workspace(registry, workspaceId)];
    const membership = new Map();
    for (const ws of workspaces) {
      for (const id of members(ws)) membership.set(id, ws.id);
    }
    const archived = new Set(registry.archivedSessionIds);
    const results = [];
    for (const item of items) {
      const id = item.sessionId;
      if (!item.blank) created.delete(id);
      if (membership.has(id) && !archived.has(id) && visible(item, created)) {
        results.push({ info: metadata(item, membership.get(id)), busy: item.running === true });
      }
    }
    return results;
  }

  function withSession({ workspaceId, sessionId, authorized }, action) {
    return run(async (controller, registry, signal) => {
      if (workspaceId === undefined) throw new HostError('WORKSPACE_NOT_FOUND');
      const entries = await catalog(controller, registry, signal, workspaceId);
      const entry = entries.find(row => row.info.id === sessionId);
      if (!entry) throw new HostError('SESSION_NOT_FOUND');
      // Recheck the connection grant after the asynchronous controller lookup,
      // immediately before dispatch. The caller supplies this hook locally.
      if (authorized && !authorized()) throw new HostError('DENIED');
      return action(controller, signal, entry, registry);
    });
  }

  return {
    available,
    workspaces: () => run((_, registry) => registry.list().map(ws => ({ id: ws.id, name: ws.title }))),
    list: ({ workspaceId } = {}) => run(async (controller, registry, signal) =>
      (await catalog(controller, registry, signal, workspaceId)).map(entry => entry.info)),
    create: ({ workspaceId } = {}) => run(async (controller, registry) => {
      workspace(registry, workspaceId);
      const { sessionId } = await controller.create({ workspaceId });
      if (!workspace(registry, workspaceId).sessionIds.includes(sessionId)) throw new HostError('SESSION_NOT_FOUND');
      if (created.size >= 256) created.delete(created.values().next().value);
      created.add(sessionId);
      return { id: sessionId, title: NEW_TITLE, workspaceId };
    }),
    read: (request = {}) => withSession(request, async (controller, signal, { info, busy }, registry) => {
      const page = await controller.events({
        address: { kind: 'session', sessionId: info.id }, maxMessages: 160,
      }, signal);
      // A cold observation may take time. Don't publish a removed or archived session.
      if (!workspace(registry, info.workspaceId).sessionIds.includes(info.id)
          || registry.archivedSessionIds.includes(info.id)) throw new HostError('SESSION_NOT_FOUND');
      return { ...info, busy, ...transcript(page) };
    }),
    send: (request = {}) => withSession(request, async (controller, signal, { info }) => {
      const { text } = request;
      if (typeof text !== 'string' || text.length > TEXT_LIMIT || !text.trim()) throw new HostError('INVALID_TEXT');
      request.onDispatch?.();
      const receipt = await controller.prompt({
        sessionId: info.id, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text }],
      }, signal);
      if (receipt?.accepted !== true) throw new HostError('HOST_ERROR');
      return { ok: true };
    }),
    cancel: (request = {}) => withSession(request, async (controller, _signal, { info }) => {
      request.onDispatch?.();
      const receipt = await controller.cancel({ sessionId: info.id });
      if (receipt?.accepted !== true) throw new HostError('HOST_ERROR');
      return { ok: true };
    }),
  };
}
