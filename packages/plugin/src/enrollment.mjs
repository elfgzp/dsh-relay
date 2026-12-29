// Enrollment never changes Node's global trust. Keep one scoped transport for
// both POSTs and never follow redirects carrying an invitation or request id.
import { request as httpsRequest } from 'node:https';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { X509Certificate } from 'node:crypto';

export function readRelayCa(file) {
  if (!file) return undefined;
  try {
    const st = statSync(file);
    if (!isAbsolute(file) || !st.isFile() || st.size > 1024 * 1024) throw Error();
    const text = readFileSync(file, 'utf8');
    const certs = /-----BEGIN CERTIFICATE-----[\sa-zA-Z0-9+/=]+-----END CERTIFICATE-----/g;
    const matches = text.match(certs);
    if (!matches?.length || text.replace(certs, '').trim()) throw Error();
    for (const cert of matches) new X509Certificate(cert);
    return text;
  } catch {
    throw new Error('请在主机上检查 Relay CA 文件 | Check the Relay CA file on the host');
  }
}

export function enrollmentTransport(base, caFile, fetchImpl) {
  const ca = readRelayCa(caFile);
  return (poll, payload) => {
    const url = base + (poll ? '/__relay/enroll/poll' : '/__relay/enroll');
    const opts = {
      method: 'POST', headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(poll ? 8000 : 10_000),
    };
    const body = JSON.stringify(payload);
    if (!ca) return fetchImpl(url, { ...opts, body, redirect: 'error' });
    return new Promise((resolve, reject) => {
      const req = httpsRequest(url, { ...opts, ca, rejectUnauthorized: true, agent: false }, res => {
        let size = 0;
        const chunks = [];
        res.on('error', reject);
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 128 * 1024) return res.destroy(new Error('Relay response too large'));
          chunks.push(chunk);
        });
        res.on('end', () => {
          const status = res.statusCode;
          resolve({
            status, ok: status >= 200 && status < 300,
            json: async () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
          });
        });
      });
      req.on('error', reject);
      req.end(body);
    });
  };
}
