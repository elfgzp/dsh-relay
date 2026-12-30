import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { accessMode, setAccessMode, relayEnabled, lanEnabled, lanAuthEnabled, settingsPath } from '../src/settings.mjs';
import { createRelayService } from '../src/service.mjs';

function config(t, settings) {
  const home = mkdtempSync(join(tmpdir(), 'relay-upgrade-'));
  const original = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  t.after(() => {
    if (original === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = original;
    rmSync(home, { recursive: true, force: true });
  });
  mkdirSync(join(home, 'dsh-relay'));
  writeFileSync(settingsPath(), JSON.stringify(settings));
  return home;
}

test('obsolete access modes cannot restore remote access or change LAN preferences', async t => {
  const home = config(t, {
    mode: 'tunnel', relayEnabled: true, lanEnabled: false, lanAuthEnabled: true,
    tunnel: { token: 'obsolete-test-value' },
  });
  writeFileSync(join(home, 'dsh-relay', 'relay-auto.json'), '{}');
  let attempts = 0;
  const service = createRelayService({
    home, port: 0, dshPort: 1,
    getAccessMode: accessMode, getLanEnabled: lanEnabled, getLanAuthEnabled: lanAuthEnabled,
    getRelayConfig: () => ({ url: 'https://relay.example.org', token: 'test-only-example' }),
  });
  t.after(() => service.dispose());
  service.startRelay = () => { attempts++; };
  assert.equal(relayEnabled(), false);
  assert.equal(await service.restoreIfNeeded(), false);
  assert.equal(attempts, 0);
  const status = await service.status();
  assert.equal(status.mode, 'lan');
  assert.equal(status.lanEnabled, false);
  assert.equal(status.lanAuthEnabled, true);
  assert.equal(status.relayRunning, false);
  assert.doesNotMatch(JSON.stringify(status), /obsolete-test-value|tunnel/i);
  assert.throws(() => setAccessMode('tunnel'), /unknown access mode/);
  assert.equal(setAccessMode('relay'), 'relay');
  assert.equal(relayEnabled(), true);
  assert.equal(lanEnabled(), false);
});

test('only legacy settings with no mode can use the old relay flag', t => {
  config(t, { relayEnabled: true });
  assert.equal(accessMode(), 'relay');
  for (const mode of [null, 'unknown', 'lan', '']) {
    writeFileSync(settingsPath(), JSON.stringify({ mode, relayEnabled: true }));
    assert.equal(accessMode(), 'lan');
  }
});

test('the distributed plugin has no external client controls or installer', () => {
  for (const path of ['../lib/index.js', '../client/client.js', '../package.json']) {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\bfrp[cs]?\b|cloudflared|natapp|tunnel\.(?:installTool|validate|start|stop)|tunnelInletPort/i);
  }
});
