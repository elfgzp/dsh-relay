// Optional browser test. React 18 supplies the two browser scripts normally
// provided by the desktop host. Only the RPC responses use sample data.
const { chromium } = require('playwright');
const { createHash } = require('node:crypto');
const { dirname, join, resolve } = require('node:path');
const { mkdirSync } = require('node:fs');
const assert = require('node:assert/strict');

const root = resolve(__dirname, '..');
async function check() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 790, height: 750 }, deviceScaleFactor: 1.5, locale: 'zh-CN' });
    await page.route('**/*', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setContent(`<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>
      * {box-sizing:border-box}
      body {margin:0;padding:22px 32px;background:#f1f4f8;color:#182338;font:14px/1.55 system-ui;--dsw-alias-label-tertiary:#59687c}
      header {font-size:13px;color:#516170;margin:0 0 12px}
      </style></head><body><header>DSH Relay · 插件设置页测试样例 · 合成数据</header><div id="root"></div></body></html>`);
    for (const module of ['react', 'react-dom']) {
      const path = join(dirname(require.resolve(module)), 'umd', module + '.production.min.js');
      await page.addScriptTag({ path });
    }
    const digest = createHash('sha256').update('local-registration').digest('hex');
    await page.evaluate(fingerprint => {
      window.calls = [];
      window.__ModuleLoader__ = { load({ factory }) {
        const mod = factory(name => {
          if (name === 'react') return React;
          if (name === 'react-dom') return ReactDOM;
          throw Error(name);
        });
        const status = {
          mode: 'relay', lanEnabled: false, relayRunning: false,
          relayConfig: { url: 'https://relay.example.org:8443', tokenSet: false, customCa: true },
        };
        async function call(channel, endpoint, payload) {
          window.calls.push({ channel, endpoint, payload });
          if (endpoint === 'relay.enroll') {
            status.enroll = { phase: 'pending', fingerprint, detail: '申请已提交，等待管理员在服务端管理台批准…（10 分钟内有效）' };
          }
          if (endpoint === 'relay.enroll.cancel') status.enroll = { phase: 'idle' };
          return { ok: true, value: status };
        }
        mod.apply({
          connection: { rpc: { call } }, effect: fn => fn(),
          slots: {
            inject: (key, cb) => cb(),
            register(opts, component) {
              if (opts.name === 'settings.section') {
                ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(component, opts.inject()));
              }
              return () => {};
            },
          },
        });
      } };
    }, digest);
    await page.addScriptTag({ path: join(root, 'packages/plugin/client/client.js') });
    const button = page.getByRole('button', { name: '申请接入', exact: true });
    await button.waitFor({ timeout: 5000 });
    assert.equal(await page.locator('input').first().getAttribute('readonly'), '');
    await button.click();
    const fingerprint = page.getByText(digest, { exact: true });
    await fingerprint.waitFor({ timeout: 3000 });
    assert.equal(await button.count(), 0);
    assert.equal(await page.getByText('申请已提交，等待管理员批准', { exact: true }).count(), 1);
    assert.deepEqual(await page.evaluate(() => window.calls.find(x => x.endpoint === 'relay.enroll')), {
      channel: '/dsh-relay', endpoint: 'relay.enroll', payload: { url: 'https://relay.example.org:8443', code: '' },
    });
    const content = await page.locator('#root').innerText();
    assert.match(content, /自建服务端/);
    assert.match(content, /局域网直连/);
    assert.doesNotMatch(content, /frp|cloudflared|natapp|外接隧道/i);
    assert.ok(await page.evaluate(() => window.calls.every(x => !x.endpoint.startsWith('tunnel.'))));
    if (process.argv.includes('--screenshot')) {
      mkdirSync(join(root, 'docs/assets'), { recursive: true });
      await page.locator('body').screenshot({ path: join(root, 'docs/assets/enrollment.png') });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth, undefined, { timeout: 3000 });
    await page.getByRole('button', { name: /取消申请/ }).click({ timeout: 3000 });
    await fingerprint.waitFor({ state: 'detached', timeout: 3000 });
    assert.equal(await button.isDisabled(), false);
    assert.deepEqual(errors, []);
    console.log('PASS Chrome settings page, provisioned address, request, fingerprint, duplicate suppression, cancel');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
