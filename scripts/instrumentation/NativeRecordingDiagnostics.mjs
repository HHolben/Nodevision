// Private, bounded lifecycle diagnostics; audio samples and waveform data are never recorded here.
import { closeSync, constants, fdatasyncSync, fstatSync, lstatSync, openSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

export function createNativeRecordingDiagnostics(directory) {
  const dir = lstatSync(directory);
  if (!dir.isDirectory() || dir.isSymbolicLink() || dir.uid !== process.getuid() || (dir.mode & 0o077)) throw Error('Diagnostics require a private recording directory');
  const path = join(directory, `native-session-${randomBytes(12).toString('hex')}.jsonl`);
  const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_APPEND, 0o600);
  let size = 0, closed = false, truncated = false, previousState, previousCleanup, previousReason;
  function write(entry, sync = false) {
    if (closed || truncated) return;
    let text = JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n';
    if (size + Buffer.byteLength(text) > 262144) { text = JSON.stringify({ time: new Date().toISOString(), event: 'diagnostic-limit-reached' }) + '\n'; truncated = true; sync = true; }
    writeSync(fd, text); size += Buffer.byteLength(text);
    if (sync) fdatasyncSync(fd);
  }
  write({ event: 'session-start', pid: process.pid }, true);
  return Object.freeze({ path,
    command(message) { write({ event: 'command', id: message.id, command: message.command, ...(message.command === 'prepare' ? { options: message.options } : {}) }, true); },
    response(value) {
      if (value.event === 'preview') return;
      if (value.event === 'verification') {
        write({ event: 'verification', endpoint: value.endpoint, indices: value.indices, total: value.total, ...(typeof value.busyInputVerified === 'boolean' ? { busyInputVerified: value.busyInputVerified } : {}) });
      } else if (value.event === 'state') {
        const important = value.state !== previousState || value.cleanupStatus !== previousCleanup || value.reason !== previousReason;
        previousState = value.state; previousCleanup = value.cleanupStatus; previousReason = value.reason;
        write({ event: 'state', state: value.state, frames: value.frames, reason: value.reason, cleanupStatus: value.cleanupStatus }, important);
      } else if (value.event === 'worker') {
        write({ event: 'worker', status: value.status, pid: value.pid, code: value.code, signal: value.signal, reason: value.reason }, true);
      } else if ('id' in value) {
        const result = value.result;
        write({ event: 'response', id: value.id, ...(value.error ? { error: value.error } : {}),
          ...(result?.device ? { device: result.device } : {}), ...(result?.wavPath ? { wavPath: result.wavPath, sha: result.sha } : {}),
          ...(result?.cleanup ? { cleanup: result.cleanup } : {}) }, true);
      }
    },
    close() { if (!closed) { try { write({ event: 'session-exit' }, true); } finally { closed = true; closeSync(fd); } } },
    get bytes() { return fstatSync(fd).size; }
  });
}
