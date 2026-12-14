// Nodevision/scripts/inst021-p2/workspace-safety.mjs
// Refuse browser qualification against linked or shared Notebook directories.
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

export async function assertDisposableWorkspace(runtime) {
  if (typeof runtime !== 'string' || runtime !== resolve(runtime) || dirname(runtime) !== '/tmp' || !basename(runtime).startsWith('nv-p2-workspace-')) throw Error('A disposable /tmp/nv-p2-workspace-* root is required.');
  for (const path of [runtime, join(runtime, 'Notebook')]) {
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink() || info.uid !== process.getuid?.() || (info.mode & 0o077) || await realpath(path) !== path) throw Error('The disposable runtime and Notebook must be private, owned directories without symbolic links.');
  }
}

export async function readInterruptedWav(runtime, name) {
  await assertDisposableWorkspace(runtime);
  if (typeof name !== 'string' || !/^p2-negative-workspace-interruption-[0-9]{10,16}\.wav$/.test(name)) throw Error('Invalid disposable interruption WAV name.');
  const file = await open(join(runtime, 'Notebook', name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat({ bigint: true });
    if (!info.isFile() || info.uid !== BigInt(process.getuid()) || info.nlink !== 1n || info.size > 2_000_000n) throw Error('The interruption WAV is not a bounded, owned regular file.');
    const buffer = Buffer.alloc(Number(info.size) + 1); let length = 0;
    while (length < buffer.length) { const { bytesRead } = await file.read(buffer, length, buffer.length - length, length); if (!bytesRead) break; length += bytesRead; }
    const after = await file.stat({ bigint: true });
    if (BigInt(length) !== info.size || after.size !== info.size || after.mtimeNs !== info.mtimeNs || after.ctimeNs !== info.ctimeNs) throw Error('The interruption WAV changed during inspection.');
    return { bytes: buffer.subarray(0, length), dev: info.dev, ino: info.ino };
  } finally { await file.close(); }
}
