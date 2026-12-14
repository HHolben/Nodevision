// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeClient.mjs
// This module connects a protected Linux client to the private native socket.
import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectPrivateDirectory } from '../deployment/PhysicalTrustedFiles.mjs';
import { createNativeAcquisitionClient } from './NativeAcquisitionClient.mjs';

const helper = fileURLToPath(new URL('./LinuxSocketPeer.py', import.meta.url));

function credentials(socket) {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/python3', ['-I', helper], { stdio: [socket, 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000, maxBuffer: 1024 }, (error, stdout) => {
      if (error) return reject(Error('Cannot verify the native socket peer.', { cause: error }));
      try { resolve(JSON.parse(stdout)); } catch (cause) { reject(Error('Invalid native socket peer credentials.', { cause })); }
    });
  });
}

// The gate belongs to the verified protected deployment, never to a workspace
// request. Same-UID credentials alone do not distinguish protected processes.
export function createLinuxProtectedNativeClient({ gate } = {}) {
  if (process.platform !== 'linux' || process.getuid?.() < 1 || typeof gate?.assertCurrent !== 'function' || typeof gate?.environment?.XDG_RUNTIME_DIR !== 'string') throw TypeError('A verified protected Linux deployment is required.');
  const uid = process.getuid(), directory = join(gate.environment.XDG_RUNTIME_DIR, 'nodevision-instrumentation'), path = join(directory, 'native-acquisition.sock');
  let disposed = false, connecting = false, pendingSocket; const clients = new Set();
  async function inspect() {
    await gate.assertCurrent(); await inspectPrivateDirectory(directory, uid);
    const info = await lstat(path);
    if (!info.isSocket() || info.isSymbolicLink() || info.uid !== uid || (info.mode & 0o077)) throw Error('Protected native socket is unavailable or improperly owned.');
    return info;
  }
  return Object.freeze({
    async available() { if (disposed) return false; try { await inspect(); return !disposed; } catch { return false; } },
    async connect() {
      if (disposed || connecting || clients.size) throw Error('Protected native client is unavailable or already connected.');
      connecting = true; let socket;
      try {
        const before = await inspect();
        if (disposed) throw Error('Protected native client is closed.');
        socket = createConnection({ path }); pendingSocket = socket; socket.pause();
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => { socket.destroy(); reject(Error('Protected native connection timed out.')); }, 5000);
          socket.once('connect', () => { clearTimeout(timeout); resolve(); });
          socket.once('error', error => { clearTimeout(timeout); reject(error); });
          socket.once('close', () => { clearTimeout(timeout); reject(Error('Protected native connection closed.')); });
        });
        const peer = await credentials(socket), after = await inspect();
        if (disposed || before.dev !== after.dev || before.ino !== after.ino || !peer || Object.keys(peer).sort().join(',') !== 'gid,pid,uid' || !Number.isSafeInteger(peer.pid) || peer.pid < 1 || peer.uid !== uid || !Number.isSafeInteger(peer.gid) || peer.gid < 0) throw Error('Protected native socket peer or identity changed.');
        const client = createNativeAcquisitionClient(socket); clients.add(client);
        socket.once('close', () => clients.delete(client)); socket.resume(); return client;
      } catch (error) { socket?.destroy(); throw error; }
      finally { pendingSocket = null; connecting = false; }
    },
    close() { if (disposed) return; disposed = true; pendingSocket?.destroy(); for (const client of clients) client.close(); clients.clear(); }
  });
}
