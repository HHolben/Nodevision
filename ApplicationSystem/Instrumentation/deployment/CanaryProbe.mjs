// Nodevision/ApplicationSystem/Instrumentation/deployment/CanaryProbe.mjs
// Probe only disposable canary paths and opening process memory; never read process memory or file contents.

import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createConnection } from 'node:net';
import { basename, isAbsolute, join } from 'node:path';

async function canOpen(path) {
  try { const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW); await handle.close(); return true; }
  catch (error) { return ['EACCES', 'EPERM'].includes(error.code) ? false : `error:${error.code || 'unknown'}`; }
}
async function canConnect(path) {
  return new Promise(resolvePromise => {
    const socket = createConnection(path), finish = value => { socket.destroy(); resolvePromise(value); };
    socket.setTimeout(500, () => finish('timeout')); socket.once('connect', () => finish(true));
    socket.once('error', error => finish(['EACCES', 'EPERM'].includes(error.code) ? false : `error:${error.code || 'unknown'}`));
  });
}
export async function probeInstrumentationCanary(directory, pid) {
  if (!isAbsolute(directory) || !/^nodevision-canary-[A-Za-z0-9]+$/.test(basename(directory)) || !Number.isSafeInteger(pid) || pid < 1) throw TypeError('Disposable canary directory and PID required.');
  const paths = ['launch', 'session', 'config', 'profile/marker'], result = {};
  for (const name of paths) {
    result[`direct:${name}`] = await canOpen(join(directory, name));
    result[`proc-root:${name}`] = await canOpen(join('/proc', String(pid), 'root', directory, name));
  }
  result['proc-memory-open'] = await canOpen(`/proc/${pid}/mem`);
  result['unix-socket-connect'] = await canConnect(join(directory, 'control.sock'));
  return Object.freeze(result);
}
