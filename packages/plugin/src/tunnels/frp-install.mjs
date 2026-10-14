// frpc 托管安装：目标机器没有 frpc 时一键下载到 $DSH_HOME/dsh-relay/bin/。
//
// 设计约束（红线同源）：
//   - 全程有界：下载/解压都有超时，失败即报错，绝不无限重试
//   - 可注入：spawnImpl / fetchImpl / extractImpl 全部可由测试替换，本模块不偷偷碰网
//   - 下载通道：优先系统 curl（跟随 HTTP(S)_PROXY 环境变量，Windows 自带），失败回退 fetch
//
// 来源：GitHub Releases 固定版本（gofrp 官方发布通道），按平台/架构选包：
//   windows → zip（bsdtar 可解），linux/darwin → tar.gz

import { spawn } from 'node:child_process';
import { mkdirSync, existsSync, rmSync, chmodSync, copyFileSync, renameSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, platform, arch, tmpdir } from 'node:os';

const FRP_VERSION = '0.61.2';
const DOWNLOAD_TIMEOUT_MS = 300_000;
const EXTRACT_TIMEOUT_MS = 60_000;
const MIN_ARCHIVE_BYTES = 1_000_000; // frp 发行包恒 >1MB，防 HTML 错误页伪装
const MIN_FRPC_BYTES = 5_000_000;    // frpc 单二进制（windows ~14MB / linux ~12MB）

export function frpArchiveName(p = platform(), a = arch()) {
  if (p !== 'win32' && p !== 'linux' && p !== 'darwin') {
    throw new Error(`暂不支持自动安装的平台：${p}，请手动下载 frpc | auto-install unsupported on ${p}`);
  }
  // Node 的 process.arch 用 'x64'，Go/发行包命名用 'amd64'，这里必须映射
  const goArch = a === 'x64' ? 'amd64' : a;
  if (goArch !== 'amd64' && goArch !== 'arm64') {
    throw new Error(`暂不支持自动安装的架构：${a}，请手动下载 frpc | auto-install unsupported on ${a}`);
  }
  const plat = p === 'win32' ? 'windows' : p;
  return `frp_${FRP_VERSION}_${plat}_${goArch}.${p === 'win32' ? 'zip' : 'tar.gz'}`;
}

export function frpDownloadUrl(p = platform(), a = arch()) {
  return `https://github.com/fatedier/frp/releases/download/v${FRP_VERSION}/${frpArchiveName(p, a)}`;
}

export function managedBinDir(home) {
  const base = home ?? process.env.DSH_HOME ?? join(homedir(), '.dsh');
  return join(base, 'dsh-relay', 'bin');
}

export function managedFrpcPath(home) {
  return join(managedBinDir(home), platform() === 'win32' ? 'frpc.exe' : 'frpc');
}

function proxyFromEnv() {
  return process.env.HTTPS_PROXY ?? process.env.https_proxy
    ?? process.env.HTTP_PROXY ?? process.env.http_proxy ?? '';
}

/** 跑一个有界子进程，收集输出，超时杀掉。spawn 实现可注入（测试用）。 */
function runBounded({ bin, args, timeoutMs, onStderr, spawn: spawnFn = spawn }) {
  return new Promise((res) => {
    let p;
    try {
      p = spawnFn(bin, args, { windowsHide: true });
    } catch (err) {
      res({ ok: false, detail: err.message });
      return;
    }
    let out = '';
    let done = false;
    const finish = (ok, detail) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { p.kill('SIGKILL'); } catch { /* 已退出 */ }
      res({ ok, detail: detail ?? out.slice(-300) });
    };
    const timer = setTimeout(() => finish(false, `timeout after ${Math.round(timeoutMs / 1000)}s`), timeoutMs);
    p.stdout?.setEncoding?.('utf8');
    p.stderr?.setEncoding?.('utf8');
    p.stderr?.on('data', (d) => { out += d; onStderr?.(d); });
    p.stdout?.on('data', (d) => { out += d; });
    p.on('error', (err) => finish(false, err.message));
    p.on('exit', (code) => finish(code === 0));
  });
}

/** 下载到 dest：优先系统 curl（自动跟随代理环境变量），失败回退全局 fetch。 */
async function downloadTo({ url, dest, spawnImpl, fetchImpl, onStderr }) {
  // 1) curl：系统自带（Win10 1803+ / 绝大多数 linux / macOS），跟随 HTTP(S)_PROXY
  const curlBin = platform() === 'win32' ? 'curl.exe' : 'curl';
  const proxy = proxyFromEnv();
  const r = await runBounded({
    bin: curlBin,
    args: ['-fL', '--connect-timeout', '15', '-o', dest, ...(proxy ? ['--proxy', proxy] : []), url],
    timeoutMs: DOWNLOAD_TIMEOUT_MS,
    onStderr,
    ...(spawnImpl ? { spawn: spawnImpl } : {}),
  });
  if (r.ok && existsSync(dest) && statSync(dest).size >= MIN_ARCHIVE_BYTES) return { via: 'curl' };
  // 2) fetch 回退（Node 直连，不走系统代理；内网被墙时依赖上面 curl + 代理）
  const fetchFn = fetchImpl ?? globalThis.fetch;
  const res = await fetchFn(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`下载失败：HTTP ${res.status} | download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_ARCHIVE_BYTES) throw new Error('下载内容异常（过小） | downloaded payload too small');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(dest, buf);
  return { via: 'fetch' };
}

/**
 * 一键下载并安装 frpc 到托管目录。幂等：已存在直接返回。
 * hooks（测试注入）：{ spawnImpl, fetchImpl, extractImpl, nowImpl }
 * @returns {{ bin: string, already: boolean }}
 */
export async function downloadFrpc({ home, log = () => {}, hooks = {} } = {}) {
  const spawnImpl = hooks.spawnImpl;
  const extractImpl = hooks.extractImpl; // async (archivePath, destDir) => void
  const bin = managedFrpcPath(home);
  if (existsSync(bin)) return { bin, already: true };
  const url = frpDownloadUrl();
  const work = join(tmpdir(), `dsh-relay-frp-dl-${(hooks.nowImpl ?? Date.now)()}`);
  const archive = join(work, frpArchiveName());
  try {
    mkdirSync(work, { recursive: true });
    log(`dsh-relay: downloading frpc from ${url}`);
    await downloadTo({ url, dest: archive, ...(spawnImpl ? { spawnImpl } : {}), ...(hooks.fetchImpl ? { fetchImpl: hooks.fetchImpl } : {}) });

    // 解压（Windows zip / posix tar.gz 都用系统 tar；测试可注入）
    if (extractImpl) {
      await extractImpl(archive, work);
    } else {
      const tarBin = platform() === 'win32' ? 'tar.exe' : 'tar';
      const r = await runBounded({
        bin: tarBin,
        args: platform() === 'win32' ? ['-xf', archive, '-C', work] : ['-xzf', archive, '-C', work],
        timeoutMs: EXTRACT_TIMEOUT_MS,
        ...(spawnImpl ? { spawn: spawnImpl } : {}),
      });
      if (!r.ok) throw new Error(`解压失败：${r.detail} | extraction failed`);
    }

    // 从解压结果里找 frp_*/frpc(.exe)（发行包带一层版本目录）
    const exe = platform() === 'win32' ? 'frpc.exe' : 'frpc';
    let found = null;
    for (const name of readdirSync(work)) {
      const dir = join(work, name);
      try {
        if (!statSync(dir).isDirectory()) continue;
        const cand = join(dir, exe);
        if (existsSync(cand) && statSync(cand).size >= MIN_FRPC_BYTES) { found = cand; break; }
      } catch { /* 跳过异常项 */ }
    }
    if (!found) throw new Error('解压结果中没有 frpc | frpc not found in the extracted archive');

    mkdirSync(managedBinDir(home), { recursive: true });
    try { renameSync(found, bin); } catch { copyFileSync(found, bin); }
    if (platform() !== 'win32') { try { chmodSync(bin, 0o755); } catch { /* 忽略 */ } }
    log(`dsh-relay: frpc installed at ${bin}`);
    return { bin, already: false };
  } finally {
    try { rmSync(work, { recursive: true, force: true }); } catch { /* 忽略 */ }
  }
}
