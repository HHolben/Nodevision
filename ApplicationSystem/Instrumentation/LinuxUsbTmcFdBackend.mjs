// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.mjs
// Isolated I/O on an already-authorized FD. This module never opens physical devices.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isTekReadOnlyQuery, isTekTransferSetup } from './TekReadOnlyQueries.mjs';
import { isAfg3102WorkerCommand } from './TekAfg3102WorkerProtocol.mjs';
import { decodeAfg3102Waveform } from '../public/Instrumentation/TekAfg3102Waveform.mjs';

export function createLinuxUsbTmcFdBackend({ fd, spawnWorker = spawn, startupTimeoutMs = 5000, requireUsbTmc = false, allowTransferSetup = false, allowAfgOutput = false } = {}) {
  if (!Number.isSafeInteger(fd) || fd < 3 || typeof spawnWorker !== 'function' || !Number.isSafeInteger(startupTimeoutMs) || startupTimeoutMs < 1 || startupTimeoutMs > 60000 || typeof requireUsbTmc !== 'boolean' || typeof allowTransferSetup !== 'boolean' || typeof allowAfgOutput !== 'boolean' || allowTransferSetup && allowAfgOutput) throw TypeError('A trusted, already-open descriptor is required.');
  const worker = spawnWorker('/usr/bin/python3', ['-I', fileURLToPath(new URL('./LinuxUsbTmcFdWorker.py', import.meta.url)), ...(requireUsbTmc ? ['--usbtmc'] : []), ...(allowTransferSetup ? ['--transfer-setup'] : []), ...(allowAfgOutput ? ['--afg-output'] : [])],
    { stdio: ['pipe', 'pipe', 'ignore', fd], env: { PATH: '/usr/bin:/bin', LANG: 'C' } });
  let pending, buffer = '', exited = false, failed = false, closePromise, readyState = 'pending', readyResolve, readyReject;
  const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; }); ready.catch(() => {});
  const done = new Promise(resolve => worker.once('close', () => { exited = true; resolve(); }));
  function fail(error) { failed = true; if (readyState === 'pending') { readyState = 'failed'; readyReject(error); } if (pending) { const item = pending; pending = undefined; item.reject(error); } }
  const startupTimer = setTimeout(() => { fail(Error('USBTMC worker startup timed out.')); worker.kill('SIGKILL'); }, startupTimeoutMs);
  startupTimer.unref(); ready.then(() => clearTimeout(startupTimer), () => clearTimeout(startupTimer));
  worker.once('error', error => { fail(error); });
  worker.once('exit', () => { exited = true; fail(Error('USBTMC I/O worker exited.')); });
  worker.stdin.on('error', error => { fail(error); if (!exited) worker.kill('SIGKILL'); });
  worker.stdout.on('error', error => { fail(error); if (!exited) worker.kill('SIGKILL'); });
  worker.stdout.setEncoding('utf8');
  worker.stdout.on('data', chunk => {
    buffer += chunk;
    if (buffer.length > 90000) { fail(Error('USBTMC worker response exceeds limit.')); worker.kill('SIGKILL'); return; }
    const end = buffer.indexOf('\n'); if (end < 0) return;
    if (end !== buffer.length - 1 || (readyState !== 'pending' && !pending)) { fail(Error('Unexpected USBTMC worker response.')); worker.kill('SIGKILL'); return; }
    let message; try { message = JSON.parse(buffer); } catch { fail(Error('Malformed USBTMC worker response.')); worker.kill('SIGKILL'); return; }
    buffer = '';
    if (readyState === 'pending') {
      if (message && Object.keys(message).length === 1 && message.error === 'busy') { fail(Error('USBTMC descriptor is already owned.')); worker.kill('SIGKILL'); return; }
      if (!message || Object.keys(message).length !== 1 || message.ready !== true) { fail(Error('USBTMC worker ownership is unconfirmed.')); worker.kill('SIGKILL'); return; }
      readyState = 'ready'; readyResolve(); return;
    }
    const item = pending; pending = undefined; item.resolve(message);
  });
  async function exchange(request, signal) {
    if (exited || failed || closePromise || pending) throw Error('USBTMC I/O worker unavailable.');
    if (signal?.aborted) throw Error('USBTMC I/O cancelled.');
    const cancelStartup = () => { fail(Error('USBTMC I/O cancelled.')); worker.kill('SIGKILL'); };
    signal?.addEventListener('abort', cancelStartup, { once: true });
    try { if (signal?.aborted) cancelStartup(); await ready; } finally { signal?.removeEventListener('abort', cancelStartup); }
    if (exited || failed || closePromise || pending || signal?.aborted) throw Error('USBTMC I/O worker unavailable.');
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
      if (!(bytes instanceof Uint8Array) || bytes.length < 2) throw TypeError('Invalid USBTMC query.');
      const prefix = new TextEncoder().encode('TRACE:DATA EMEMORY,');
      if (allowAfgOutput && bytes.length >= prefix.length && prefix.every((value,index) => bytes[index] === value)) {
        if (bytes.at(-1) !== 10 || bytes.length > 262180) throw Error('Invalid AFG3102 waveform transfer.');
        const block = bytes.slice(prefix.length,-1); decodeAfg3102Waveform(block);
        const response = await exchange({ afg_waveform:Buffer.from(block).toString('base64') },signal);
        if (!response || Object.keys(response).length !== 1 || response.ok !== true) throw Error('Invalid AFG3102 waveform write response.');
        return;
      }
      if (bytes.length > 129) throw TypeError('Invalid USBTMC query.');
      const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const command = value.slice(0,-1);
      if (!value.endsWith('\n') || !(allowAfgOutput ? isAfg3102WorkerCommand(command) : isTekReadOnlyQuery(command) || allowTransferSetup && isTekTransferSetup(command))) throw Error('Unauthorized USBTMC query.');
      const response = await exchange(allowAfgOutput ? { afg_command:command } : { query:command }, signal);
      if (!response || Object.keys(response).length !== 1 || response.ok !== true) throw Error('Invalid USBTMC write response.');
    },
    async read({ signal, maxBytes } = {}) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw TypeError('Invalid USBTMC read limit.');
      const limit = Math.min(maxBytes, 65536), response = await exchange({ read: limit }, signal);
      if (!response || Object.keys(response).length !== 1 || typeof response.data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(response.data)) throw Error('Invalid USBTMC read response.');
      const bytes = Buffer.from(response.data, 'base64'); if (bytes.length > limit) throw Error('USBTMC read exceeded limit.'); return bytes;
    }, close, ready, terminated: done
  });
}
