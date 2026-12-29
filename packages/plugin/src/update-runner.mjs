import { randomUUID } from 'node:crypto';

// Accept only exact releases, including numbered pre-releases. The DSH manager
// independently validates semver and checks the actual installed origin.
function parse(version) {
  if (typeof version !== 'string' || version.length > 128) return;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(version);
  if (!match) return;
  const parts = [...match.slice(1, 4), ...(match[4]?.split('.') ?? [])];
  if (parts.some(p => /^0\d+$/.test(p))) return;
  return parts.map(p => /^\d+$/.test(p) ? BigInt(p) : p);
}

function newer(next, current) {
  for (let i = 0; i < Math.max(next.length, current.length); i++) {
    const a = next[i], b = current[i];
    if (a === b) continue;
    if (a === undefined) return i === 3;
    if (b === undefined) return i !== 3;
    if (typeof a !== typeof b) return typeof a === 'string';
    return a > b;
  }
  return false;
}

// Conservative subset of DSH's pinnedGitOrigin. Keep the transport, repository
// and optional package directory identical. No branch, alias or extra options.
function gitOrigin(spec) {
  if (typeof spec !== 'string' || spec.length > 1024) return;
  const m = /^((?:(?:github|gitlab|bitbucket):|git\+https:\/\/|git\+ssh:\/\/git@)[\w.-]+(?:\/[\w.-]+)+)#[a-fA-F0-9]{40}(?:&path:([\w.-]+(?:\/[\w.-]+)*))?$/.exec(spec);
  if (!m || /(?:^|[/:])\.{1,2}(?:\/|$)/.test(spec)) return;
  return m[1] + '#' + (m[2] || '');
}

async function idle(ctx) {
  try {
    const roster = ctx.get?.('agents') ?? ctx.agents;
    const agents = roster.list();
    const jobs = ctx.get?.('jobs') ?? ctx.jobs;
    if (typeof ctx.waterfall !== 'function' || !Array.isArray(agents)) return false;
    for (const agent of agents) {
      const activity = await ctx.waterfall('workspace/session-activity', { sessionId: agent.id }, async () => []);
      if (!Array.isArray(activity) || activity.length) return false;
    }
    const checked = new Set(agents.map(a => a.id));
    const latest = roster.list();
    if (latest.length !== checked.size || latest.some(a => !checked.has(a.id))) return false;
    if (latest.some(a => a.status === 'running' || a.inbox.nextTurn.length || a.inbox.nextStep.length)) return false;
    return [undefined, ...agents].every(a => !jobs.list(a?.id).some(j => j.status === 'running' || j.status === 'stopping'));
  } catch {
    return false;
  }
}

export function createUpdateRunner(ctx, { name = 'dsh-relay', currentVersion, release, restart } = {}) {
  // Snapshot the local administrator's decision. Neither public method takes
  // request parameters, so a peer cannot choose a package, version or command.
  const version = release?.version;
  const spec = release?.spec;
  const unsupported = Object.freeze({ state: 'unsupported' });
  let running = false;
  async function check(manager) {
    const next = parse(version), current = parse(currentVersion);
    if (!next || !current || typeof manager?.listBundles !== 'function' ||
        typeof manager.updateBundle !== 'function') return unsupported;
    if (!newer(next, current)) return { state: 'current', version: currentVersion };
    const rows = await manager.listBundles({ names: [name] });
    const bundle = rows.find(b => b.name === name);
    if (!bundle?.installed || !bundle.enabled || bundle.availability !== 'profile' || bundle.error ||
        bundle.readOnlyReason || bundle.version !== currentVersion || bundle.official) return unsupported;
    if (bundle.update === 'registry') {
      if (spec !== undefined || !bundle.source?.startsWith(name + '@') ||
          !/^[~^]?[0-9A-Za-z][0-9A-Za-z.-]*$/.test(bundle.source.slice(name.length + 1))) return unsupported;
    } else if (bundle.update === 'git') {
      if (!gitOrigin(spec) || gitOrigin(spec) !== gitOrigin(bundle.source) || bundle.source === spec) return unsupported;
    } else return unsupported;
    return { state: 'available', version };
  }

  async function execute(apply) {
    if (running) return { state: 'busy' };
    if (apply) running = true;
    try {
      const manager = ctx.get?.('pluginManager') ?? ctx.pluginManager;
      const status = await check(manager);
      if (status.state !== 'available') return status;
      if (!await idle(ctx)) return { state: 'busy', version };
      if (!apply) return status;
      const receipt = await manager.updateBundle(name, version, {
        requestId: randomUUID(), ...(spec === undefined ? {} : { spec }),
      });
      const result = receipt?.result;
      if (receipt?.from !== currentVersion || receipt.to !== version || receipt.step !== 'install' ||
          receipt.restore || result?.changed !== true || result.error || result.enabled === false ||
          !['install', 'enable'].includes(result.stage)) return { state: 'failed' };
      if (result.application === 'applied') return { state: 'applied', version };
      if (result.application !== 'restart-required') return { state: 'failed' };
      if (typeof restart === 'function' && await idle(ctx)) {
        try {
          if (await restart() === true) return { state: 'restarting', version };
        } catch {
          // Installation succeeded, but no restart was confirmed.
        }
      }
      return { state: 'restart-required', version };
    } catch {
      return { state: 'failed' };
    } finally {
      if (apply) running = false;
    }
  }
  return { inspect: () => execute(false), run: () => execute(true) };
}
