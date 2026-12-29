// macOS/Linux: exercise the installed Desktop CLI in a disposable profile.
// No credentials, real user settings, app launch or server registration.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cli = process.env.DSH_CLI;
assert.ok(cli && isAbsolute(cli), 'Set DSH_CLI to the absolute path of the Desktop CLI launcher');
const plugin = fileURLToPath(new URL('../packages/plugin/', import.meta.url));
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const version = read(join(plugin, 'package.json')).version;
const dir = mkdtempSync(join(tmpdir(), 'relay-cli-'));
const profile = join(dir, '.dsh/profiles/desktop');
const manifest = join(profile, 'package.json');
const bundles = ['@deepseek-ai/dsh-desktop-host', '@deepseek-ai/dsh-web-app'];
try {
  mkdirSync(profile, { recursive: true });
  writeFileSync(manifest, JSON.stringify({ name: 'desktop-fixture', private: true,
    dependencies: {}, dsh: { profile: { bundles } } }));
  writeFileSync(join(profile, 'pnpm-workspace.yaml'), 'nodeLinker: hoisted\nautoInstallPeers: false\nfetchRetries: 0\n');
  writeFileSync(join(profile, 'cordis.patch.yml'), '# preserved\n');
  execFileSync('pnpm', ['pack', '--pack-destination', dir], { cwd: plugin, stdio: 'pipe' });
  const env = {
    PATH: process.env.PATH, LANG: 'en_US.UTF-8', CI: 'true',
    HOME: dir, USERPROFILE: dir, DSH_HOME: join(dir, '.dsh'), TMPDIR: dir,
    XDG_CACHE_HOME: join(dir, 'cache'), XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_STATE_HOME: join(dir, 'state'), XDG_DATA_HOME: join(dir, 'data'),
    PNPM_HOME: join(dir, 'pnpm'), npm_config_cache: join(dir, 'npm-cache'),
  };
  const run = (...args) => execFileSync(cli, args, { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' });
  const install = () => run('plugin', '--profile', 'desktop', 'add',
    'file:' + join(dir, 'dsh-relay-' + version + '.tgz'), '--offline', '--ignore-scripts');
  install();
  install();
  const installed = join(profile, 'node_modules/dsh-relay');
  assert.equal(read(join(installed, 'package.json')).version, version);
  assert.deepEqual(read(manifest).dsh.profile.bundles, [...bundles, 'dsh-relay']);
  assert.equal(readFileSync(join(profile, 'cordis.patch.yml'), 'utf8'), '# preserved\n');
  for (const file of ['lib/index.js', 'client/client.js', 'cordis.patch.yml']) {
    assert.deepEqual(readFileSync(join(installed, file)), readFileSync(join(plugin, file)));
  }
  assert.deepEqual(readFileSync(join(installed, "LICENSE")), readFileSync(join(plugin, "../../LICENSE")));
  const host = await import(pathToFileURL(join(installed, 'lib/index.js')));
  assert.equal(host.name, 'dsh-relay');
  assert.equal(typeof host.apply, 'function');
  console.log('PASS Desktop CLI', run('--version').trim(), 'plugin', version, 'offline install twice, bundles, exports and file checks');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
