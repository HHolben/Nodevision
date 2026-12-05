// Nodevision/ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs
// A separately launched identity creates only disposable canaries and holds a private test socket.

import { chmod, lstat, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

const runtime = process.env.XDG_RUNTIME_DIR;
if (!runtime || !runtime.startsWith('/') || process.getuid?.() === 0) throw Error('A non-root identity and private XDG_RUNTIME_DIR are required.');
const stat = await lstat(runtime);
if (stat.isSymbolicLink() || !stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) throw Error('Runtime directory must be private and owned by this identity.');
const directory = await mkdtemp(join(resolve(runtime), 'nodevision-canary-'));
let server;
try {
  await mkdir(join(directory, 'profile'), { mode: 0o700 });
  await mkdir(join(directory, 'recordings'), { mode: 0o700 });
  for (const path of ['launch', 'session', 'config', 'profile/marker', 'recordings/marker', 'sample-buffer']) await writeFile(join(directory, path), 'disposable-canary\n', { flag: 'wx', mode: 0o600 });
  const socket = join(directory, 'control.sock'); server = createServer(connection => connection.destroy());
  await new Promise((resolvePromise, reject) => { server.once('error', reject); server.listen(socket, resolvePromise); });
  await chmod(socket, 0o600);
  console.log(JSON.stringify({ directory, pid: process.pid, uid: process.getuid(), socket, note: 'Disposable canaries only; stop with SIGTERM.' }));
  await new Promise(resolvePromise => { for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, resolvePromise); });
} finally {
  if (server?.listening) await new Promise(resolvePromise => server.close(resolvePromise));
  await rm(directory, { recursive: true, force: true });
}
