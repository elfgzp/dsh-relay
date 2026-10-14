// frpc 托管安装单测：全部网络/子进程/解压 mock，不真实下载。
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { EventEmitter } from 'node:events';

import { frpArchiveName, frpDownloadUrl, managedFrpcPath, downloadFrpc } from '../src/tunnels/frp-install.mjs';

describe('frp-install 纯函数', () => {
  test('平台/架构 → 发行包名与下载 URL', () => {
    assert.equal(frpArchiveName('win32', 'amd64'), 'frp_0.61.2_windows_amd64.zip');
    assert.equal(frpArchiveName('win32', 'x64'), 'frp_0.61.2_windows_amd64.zip', 'Node process.arch 的 x64 必须映射为发行包的 amd64');
    assert.equal(frpArchiveName('linux', 'amd64'), 'frp_0.61.2_linux_amd64.tar.gz');
    assert.equal(frpArchiveName('darwin', 'arm64'), 'frp_0.61.2_darwin_arm64.tar.gz');
    assert.match(frpDownloadUrl('win32', 'amd64'), /^https:\/\/github\.com\/fatedier\/frp\/releases\/download\/v0\.61\.2\//);
  });
  test('不支持的平台/架构 → 明确报错（引导手动下载）', () => {
    assert.throws(() => frpArchiveName('freebsd', 'amd64'), /手动|manual|unsupported/i);
    assert.throws(() => frpArchiveName('linux', 'riscv64'), /手动|manual|unsupported/i);
  });
});

describe('frp-install downloadFrpc（全部注入 mock）', () => {
  function fakeChild() {
    const c = new EventEmitter();
    c.pid = 100000 + Math.floor(Math.random() * 899999);
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.kill = () => {};
    return c;
  }

  /** curl mock：往 -o 指定路径写一个 2MB 文件（> MIN_ARCHIVE_BYTES）后 exit 0。 */
  function curlOkSpawn(archiveBytes = 2 * 1024 * 1024) {
    return (bin, args) => {
      const c = fakeChild();
      if (/curl/i.test(bin)) {
        const i = args.indexOf('-o');
        queueMicrotask(() => {
          try { writeFileSync(args[i + 1], Buffer.alloc(archiveBytes)); } catch { /* 忽略 */ }
          c.emit('exit', 0, null);
        });
      } else {
        queueMicrotask(() => c.emit('exit', 0, null));
      }
      return c;
    };
  }

  /** extract mock：在工作目录还原发行包布局 frp_<ver>_<plat>_<arch>/frpc(.exe)，内容 6MB。 */
  function fakeExtract() {
    return async (archivePath, destDir) => {
      const exe = process.platform === 'win32' ? 'frpc.exe' : 'frpc';
      const dir = join(destDir, `frp_0.61.2_${process.platform === 'win32' ? 'windows' : process.platform}_${process.arch}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, exe), Buffer.alloc(6 * 1024 * 1024));
    };
  }

  test('下载 → 解压 → 落位托管目录；幂等二次调用 already', async () => {
    const home = mkdtempSync(join(tmpdir(), 'relay-frp-install-'));
    try {
      const r1 = await downloadFrpc({ home, hooks: { spawnImpl: curlOkSpawn(), extractImpl: fakeExtract() } });
      assert.equal(r1.already, false);
      assert.equal(r1.bin, managedFrpcPath(home));
      assert.ok(existsSync(r1.bin), 'frpc 必须落位托管目录');
      assert.ok(statSync(r1.bin).size >= 5_000_000);
      const r2 = await downloadFrpc({ home, hooks: { spawnImpl: curlOkSpawn(), extractImpl: fakeExtract() } });
      assert.equal(r2.already, true, '已存在时必须幂等返回');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test('curl 失败且 fetch 404 → 明确报错，不留半成品', async () => {
    const home = mkdtempSync(join(tmpdir(), 'relay-frp-install-fail-'));
    try {
      const failSpawn = (bin, args) => {
        const c = fakeChild();
        queueMicrotask(() => c.emit('exit', 1, null));
        return c;
      };
      await assert.rejects(
        () => downloadFrpc({
          home,
          hooks: { spawnImpl: failSpawn, extractImpl: fakeExtract(), fetchImpl: async () => ({ ok: false, status: 404 }) },
        }),
        /HTTP 404|下载失败/,
      );
      assert.ok(!existsSync(managedFrpcPath(home)), '失败时不得落位 frpc');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test('解压结果里没有 frpc → 明确报错', async () => {
    const home = mkdtempSync(join(tmpdir(), 'relay-frp-install-empty-'));
    try {
      const emptyExtract = async (archivePath, destDir) => {
        mkdirSync(join(destDir, 'frp_0.61.2_x'), { recursive: true });
      };
      await assert.rejects(
        () => downloadFrpc({ home, hooks: { spawnImpl: curlOkSpawn(), extractImpl: emptyExtract } }),
        /frpc not found|没有 frpc/,
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test('下载内容过小（错误页伪装）→ curl 成功但内容校验失败回退 fetch 后报错', async () => {
    const home = mkdtempSync(join(tmpdir(), 'relay-frp-install-small-'));
    try {
      await assert.rejects(
        () => downloadFrpc({
          home,
          hooks: {
            spawnImpl: curlOkSpawn(1024), // 1KB：小于 MIN_ARCHIVE_BYTES → curl 通道判失败
            extractImpl: fakeExtract(),
            fetchImpl: async () => ({ ok: false, status: 403 }),
          },
        }),
        /HTTP 403|下载失败/,
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
