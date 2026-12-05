// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.mjs
// Isolated I/O on an already-authorized FD. This module never opens physical devices.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isTekReadOnlyQuery } from './TekReadOnlyQueries.mjs';

export function createLinuxUsbTmcFdBackend({ fd } = {}) {
  if (!Number.isSafeInteger(fd) || fd < 3) throw TypeError('A trusted, already-open descriptor is required.');
  const worker = spawn('/usr/bin/python3', ['-I', fileURLToPath(new URL('./LinuxUsbTmcFdWorker.py', import.meta.url))],
    { stdio: ['pipe', 'pipe', 'ignore', fd], env: { PATH: '/usr/bin:/bin', LANG: 'C' } });
  let pending, buffer = '', exited = false, closePromise;
  const done = new Promise(resolve => worker.once('exit', () => { exited = true; resolve(); }));
  function fail(error) { if (pending) { const item = pending; pending = undefined; item.reject(error); } }
  worker.once('error', error => { fail(error); });
  worker.once('exit', () => fail(Error('USBTMC I/O worker exited.')));
  worker.stdin.on('error', error => { fail(error); if (!exited) worker.kill('SIGKILL'); });
  worker.stdout.on('error', error => { fail(error); if (!exited) worker.kill('SIGKILL'); });
  worker.stdout.setEncoding('utf8');
  worker.stdout.on('data', chunk => {
    buffer += chunk;
    if (buffer.length > 90000) { fail(Error('USBTMC worker response exceeds limit.')); worker.kill('SIGKILL'); return; }
    const end = buffer.indexOf('\n'); if (end < 0) return;
    if (end !== buffer.length - 1 || !pending) { fail(Error('Unexpected USBTMC worker response.')); worker.kill('SIGKILL'); return; }
    let message; try { message = JSON.parse(buffer); } catch { fail(Error('Malformed USBTMC worker response.')); worker.kill('SIGKILL'); return; }
    buffer = ''; const item = pending; pending = undefined; item.resolve(message);
  });
  async function exchange(request, signal) {
    if (exited || closePromise || pending || signal?.aborted) throw Error('USBTMC I/O worker unavailable.');
    let cancel;
    try {
      const result = new Promise((resolve, reject) => { pending = { resolve, reject }; });
      cancel = () => { fail(Error('USBTMC I/O cancelled.')); worker.kill('SIGKILL'); };
      signal?.addEventListener('abort', cancel, { once: true });
      if (signal?.aborted) cancel(); else worker.stdin.write(`${JSON.stringify(request)}\n`, error => { if (error) { fail(error); worker.kill('SIGKILL'); } });
      return await result;
    } finally { signal?.removeEventListener('abort', cancel); }
  }
  async function close() {
    if (closePromise) return closePromise;
    closePromise = (async () => {
      fail(Error('USBTMC I/O closed.')); if (!exited) worker.kill('SIGKILL');
      let timer; try { await Promise.race([done, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('USBTMC worker termination unconfirmed.')), 1000); })]); }
      finally { clearTimeout(timer); }
    })(); return closePromise;
  }
  return Object.freeze({
    async write(bytes, { signal } = {}) {
      if (!(bytes instanceof Uint8Array) || bytes.length < 2 || bytes.length > 129) throw TypeError('Invalid USBTMC query.');
      const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!value.endsWith('\n') || !isTekReadOnlyQuery(value.slice(0, -1))) throw Error('Unauthorized USBTMC query.');
      const response = await exchange({ query: value.slice(0, -1) }, signal);
      if (!response || Object.keys(response).length !== 1 || response.ok !== true) throw Error('Invalid USBTMC write response.');
    },
    async read({ signal, maxBytes } = {}) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw TypeError('Invalid USBTMC read limit.');
      const limit = Math.min(maxBytes, 65536), response = await exchange({ read: limit }, signal);
      if (!response || Object.keys(response).length !== 1 || typeof response.data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(response.data)) throw Error('Invalid USBTMC read response.');
      const bytes = Buffer.from(response.data, 'base64'); if (bytes.length > limit) throw Error('USBTMC read exceeded limit.'); return bytes;
    }, close
  });
}
