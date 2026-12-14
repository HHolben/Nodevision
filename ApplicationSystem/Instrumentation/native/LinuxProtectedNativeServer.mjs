// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeServer.mjs
// This module owns a private native socket inside the protected login session.
import { spawn } from 'node:child_process';
import { chmod, lstat, unlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectPrivateDirectory } from '../deployment/PhysicalTrustedFiles.mjs';

const entry = fileURLToPath(new URL('./LinuxProtectedNativeConnection.mjs', import.meta.url));

// Each accepted descriptor is checked by the existing connection entry using
// SO_PEERCRED and the full deployment gate. A stale socket is never unlinked.
export async function startLinuxProtectedNativeServer({ gate, launch = spawn } = {}) {
  const uid = process.getuid?.();
  if (!Number.isSafeInteger(uid) || uid < 1 || typeof gate?.assertCurrent !== 'function' || typeof gate?.environment?.XDG_RUNTIME_DIR !== 'string' || typeof launch !== 'function') throw TypeError('A protected session is required.');
  await gate.assertCurrent();
  const directory = join(gate.environment.XDG_RUNTIME_DIR, 'nodevision-instrumentation'), path = join(directory, 'native-acquisition.sock');
  await inspectPrivateDirectory(directory, uid);
  try { await lstat(path); throw Error('Native socket path already exists; inspect it before restarting.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  let child, closing = false;
  const server = createServer({ pauseOnConnect: true }, socket => {
    socket.on('error', () => {});
    if (closing || child) { socket.destroy(); return; }
    try {
      child = launch('/usr/bin/node', [entry], { stdio: [socket, 'ignore', 'inherit'], env: gate.environment });
      const current = child;
      current.once('error', () => { if (child === current) child = null; });
      current.once('exit', () => { if (child === current) child = null; });
    } catch { child = null; }
    socket.destroy();
  });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path, resolve); });
    await chmod(path, 0o600);
    const info = await lstat(path, { bigint: true });
    if (!info.isSocket() || info.uid !== BigInt(uid) || (info.mode & 0o077n)) throw Error('Native socket ownership or mode is invalid.');
    server.on('error', () => { server.close(); });
    return Object.freeze({ async close() {
      if (closing) return; closing = true;
      const running = child;
      let exited;
      if (running && running.exitCode === null && running.signalCode === null) {
        exited = new Promise((resolve, reject) => {
          const force = setTimeout(() => running.kill('SIGKILL'), 3000), deadline = setTimeout(() => reject(Error('Native child cleanup is unconfirmed.')), 6000);
          const done = () => { clearTimeout(force); clearTimeout(deadline); resolve(); };
          running.once('exit', done); running.once('error', done); running.kill('SIGTERM');
        });
      }
      await new Promise(resolve => server.close(resolve));
      if (exited) await exited;
      const current = await lstat(path, { bigint: true }).catch(() => null);
      if (current?.isSocket() && current.dev === info.dev && current.ino === info.ino) await unlink(path);
    } });
  } catch (error) { server.close(); throw error; }
}
