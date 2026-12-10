// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.mjs
// Root-controlled input checks for the physical launcher. Root and the kernel are trusted.
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';

async function openRootFile(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path || await realpath(path) !== path) throw Error('Trusted path is unavailable or contains a symbolic link.');
  let entry;
  for (let current = path; ; current = dirname(current)) {
    const info = await lstat(current);
    if (info.isSymbolicLink() || info.uid !== 0 || (info.mode & 0o022) || (current === path ? !info.isFile() || info.nlink !== 1 : !info.isDirectory())) throw Error('Trusted path is not root-controlled.');
    if (current === path) entry = info;
    if (current === dirname(current)) break;
  }
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.uid !== 0 || (info.mode & 0o022) || info.dev !== entry.dev || info.ino !== entry.ino) throw Error('Trusted file changed while opening.');
    return { file, info };
  } catch (error) { await file.close(); throw error; }
}

export async function readRootControlledFile(path, limit) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1024 * 1024) throw TypeError('Invalid trusted file limit.');
  const { file, info } = await openRootFile(path);
  try {
    if (info.size > limit) throw Error('Trusted file exceeds its limit.');
    const buffer = Buffer.alloc(limit + 1); let length = 0;
    while (length < buffer.length) { const result = await file.read(buffer, length, buffer.length - length, length); if (!result.bytesRead) break; length += result.bytesRead; }
    if (length > limit || length !== info.size) throw Error('Trusted file changed or exceeds its limit.');
    return buffer.subarray(0, length);
  } finally { await file.close(); }
}

export async function hashRootControlledExecutable(path) {
  const canonical = await realpath(path), { file, info } = await openRootFile(canonical);
  try {
    if (!(info.mode & 0o111) || info.size > 1024 * 1024 * 1024) throw Error('Trusted executable is invalid or too large.');
    const hash = createHash('sha256'), buffer = Buffer.alloc(65536); let offset = 0;
    while (offset <= info.size) { const { bytesRead } = await file.read(buffer, 0, buffer.length, offset); if (!bytesRead) break; offset += bytesRead; if (offset > info.size) throw Error('Trusted executable changed during hashing.'); hash.update(buffer.subarray(0, bytesRead)); }
    if (offset !== info.size) throw Error('Trusted executable changed during hashing.');
    return Object.freeze({ path: canonical, sha256: hash.digest('hex') });
  } finally { await file.close(); }
}

export async function inspectPrivateDirectory(path, uid) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path || !Number.isSafeInteger(uid) || uid < 1 || await realpath(path) !== path) throw Error('Private directory path is invalid.');
  const info = await lstat(path, { bigint: true });
  if (!info.isDirectory() || info.isSymbolicLink() || info.uid !== BigInt(uid) || (info.mode & 0o077n)) throw Error('Private directory is not owned and confined to the protected identity.');
  return Object.freeze({ path, dev: info.dev.toString(), ino: info.ino.toString() });
}

export async function readPrivateFile(directory, name, uid, limit) {
  if (!/^[A-Za-z0-9_.-]{1,80}$/.test(name) || !Number.isSafeInteger(limit) || limit < 1 || limit > 16384) throw TypeError('Invalid private review file.');
  await inspectPrivateDirectory(directory, uid);
  const path = `${directory}/${name}`, file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || ![0, uid].includes(info.uid) || (info.mode & 0o077) || info.size > limit) throw Error('Private review file is invalid.');
    const buffer = Buffer.alloc(limit + 1); let length = 0;
    while (length < buffer.length) { const result = await file.read(buffer, length, buffer.length - length, length); if (!result.bytesRead) break; length += result.bytesRead; }
    if (length !== info.size) throw Error('Private review file changed or exceeds its limit.');
    return buffer.subarray(0, length);
  } finally { await file.close(); }
}
