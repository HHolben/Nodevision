// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingLock.mjs
// This module coordinates modern recording writers using a kernel-managed lock and a compatibility marker. It never removes a legacy directory lock, whose owner cannot be established safely.
import { constants } from 'node:fs';
import { lstat, open, readlink, symlink, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const marker = /^\.nv-recording-writer-v1-[a-f0-9]{48}$/;
const busy = () => Object.assign(Error('Protected recording store is busy.'), { code: 'STORE_BUSY' });
// FileHandle finalizers must never release an active transaction's kernel lock.
const activeDirectories = new Set();

async function lockDescriptor(fd) {
  const child = spawn('/usr/bin/python3', ['-I', fileURLToPath(new URL('./ProtectedRecordingLock.py', import.meta.url))],
    { stdio: ['ignore', 'ignore', 'ignore', fd], env: { PATH: '/usr/bin:/bin', LANG: 'C' } });
  let timer;
  try {
    const result = await new Promise((resolve, reject) => {
      child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal }));
      timer = setTimeout(() => { child.kill('SIGKILL'); child.unref(); reject(Error('Recording store lock worker did not terminate.')); }, 5000); timer.unref();
    });
    if (result.signal || ![0, 75].includes(result.code)) throw Error('Recording store lock could not be confirmed.');
    if (result.code === 75) throw busy();
  } finally { clearTimeout(timer); }
}

export async function acquireRecordingLock(root, expected, checkRoot) {
  const directory = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  activeDirectories.add(directory);
  const path = join(root, '.write-lock'), token = `.nv-recording-writer-v1-${randomBytes(24).toString('hex')}`;
  let owned = false;
  async function closeDirectory() { await directory.close(); activeDirectories.delete(directory); }
  try {
    const info = await directory.stat({ bigint: true });
    if (info.dev !== expected.dev || info.ino !== expected.ino || info.uid !== expected.uid) throw Error('Protected recording directory changed.');
    await lockDescriptor(directory.fd); await checkRoot();
    try {
      const current = await lstat(path);
      if (!current.isSymbolicLink() || !marker.test(await readlink(path))) throw busy();
      await unlink(path);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await symlink(token, path); owned = true; }
    catch (error) { if (error.code === 'EEXIST') throw busy(); throw error; }
    return async () => {
      try {
        await checkRoot();
        if (!owned || await readlink(path) !== token) throw Error('Recording lock ownership is unconfirmed.');
        await unlink(path); owned = false;
      } finally { await closeDirectory(); }
    };
  } catch (error) {
    if (owned) { try { await checkRoot(); if (await readlink(path) === token) await unlink(path); } catch {} }
    await closeDirectory(); throw error;
  }
}
