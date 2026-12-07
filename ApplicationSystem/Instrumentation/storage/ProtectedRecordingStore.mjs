// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.mjs
// Private, revision-aware PCM16 storage. The caller owns the isolated runtime and export policy.
import { constants } from 'node:fs';
import { open, lstat, readdir, realpath, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { inspectPcm16RecordingFile } from '../../public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';
import { acquireRecordingLock } from './ProtectedRecordingLock.mjs';

const idOk = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
const revisionOk = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const digest = data => createHash('sha256').update(data).digest('hex');
const cancelled = signal => { if (signal?.aborted) throw Error('Recording save cancelled.'); };
async function readRegular(path, limit) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat(); if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) throw Error('Invalid protected recording file.');
    const data = Buffer.alloc(stat.size + 1); let count = 0;
    while (count < data.length) { const read = await file.read(data, count, data.length - count, count); if (!read.bytesRead) break; count += read.bytesRead; }
    if (count !== stat.size) throw Error('Protected recording file changed during read.'); return data.subarray(0, count);
  }
  finally { await file.close(); }
}
async function writeExclusive(path, bytes) {
  const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
}

export async function createProtectedRecordingStore({ directory, maxFileBytes = 32 * 1024 * 1024, maxStoreBytes = 128 * 1024 * 1024, onCheckpoint } = {}) {
  if (typeof directory !== 'string' || !directory.startsWith('/') || !Number.isSafeInteger(maxFileBytes) || maxFileBytes < 44 || !Number.isSafeInteger(maxStoreBytes) || maxStoreBytes < maxFileBytes || (onCheckpoint !== undefined && typeof onCheckpoint !== 'function')) throw TypeError('Invalid protected recording store configuration.');
  const root = resolve(directory), stat = await lstat(root, { bigint: true });
  if (!stat.isDirectory() || stat.isSymbolicLink() || typeof process.getuid !== 'function' || stat.uid !== BigInt(process.getuid()) || (stat.mode & 0o077n) || await realpath(root) !== root) throw Error('Recording directory must be private and owned by this identity, without symbolic links.');
  async function checkRoot() {
    const current = await lstat(root, { bigint: true });
    if (!current.isDirectory() || current.isSymbolicLink() || current.dev !== stat.dev || current.ino !== stat.ino || current.uid !== stat.uid || (current.mode & 0o077n) || await realpath(root) !== root) throw Error('Protected recording directory changed; cleanup is unconfirmed.');
  }
  async function cleanInterruptedWrites() {
    for (const name of await readdir(root)) {
      if (!/^\.(?:head|revision)-[a-f0-9]{48}$/.test(name)) continue;
      const path = join(root, name), item = await lstat(path);
      if (!item.isFile() || item.isSymbolicLink() || item.nlink !== 1) throw Error('Invalid interrupted recording write.');
      await rm(path);
    }
  }
  async function head(id) {
    await checkRoot();
    try { const bytes = await readRegular(join(root, `${id}.head`), 64); const revision = bytes.toString('ascii'); if (!revisionOk(revision)) throw Error('Invalid recording revision.'); return revision; }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async function load(id) {
    if (!idOk(id)) throw TypeError('Invalid recording identity.');
    const revision = await head(id); if (!revision) throw Error('Recording not found.');
    const data = await readRegular(join(root, `${id}.${revision}.wav`), maxFileBytes);
    if (digest(data) !== revision) throw Error('Recording revision integrity mismatch.');
    const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength); inspectPcm16RecordingFile(bytes);
    return Object.freeze({ id, bytes, diskRevision: revision });
  }
  async function list() {
    await checkRoot();
    const names = await readdir(root);
    if (names.length > 10000) throw Error('Protected recording store entry limit exceeded.');
    return Object.freeze(names.filter(name => /^[a-f0-9]{48}\.head$/.test(name)).map(name => name.slice(0, 48)).sort());
  }
  async function revisions(id) {
    if (!idOk(id)) throw TypeError('Invalid recording identity.');
    const current = await head(id); if (!current) throw Error('Recording not found.');
    const names = await readdir(root); if (names.length > 10000) throw Error('Protected recording store entry limit exceeded.');
    const prefix = `${id}.`, matches = names.filter(name => name.startsWith(prefix) && /^[a-f0-9]{64}\.wav$/.test(name.slice(prefix.length))).sort();
    const prior = matches.filter(name => name !== `${id}.${current}.wav`), entries = [];
    for (const name of prior.slice(0, 1024)) {
      const info = await lstat(join(root, name));
      if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('Invalid recording revision entry.');
      entries.push(Object.freeze({ revision: name.slice(prefix.length, -4), bytes: info.size }));
    }
    return Object.freeze({ current, entries: Object.freeze(entries), hasMore: prior.length > entries.length });
  }
  async function prune({ id, expected, revisions: selected, signal } = {}) {
    if (!idOk(id) || !revisionOk(expected) || !Array.isArray(selected) || !selected.length || selected.length > 1024 || selected.some(value => !revisionOk(value) || value === expected) || new Set(selected).size !== selected.length) throw TypeError('Invalid recording revision cleanup request.');
    cancelled(signal); await checkRoot(); const release = await acquireRecordingLock(root, stat, checkRoot); let changed = false;
    try {
      if (await head(id) !== expected) throw Object.assign(Error('Recording revision conflict.'), { code: 'REVISION_CONFLICT' });
      if ((await load(id)).diskRevision !== expected) throw Object.assign(Error('Recording revision conflict.'), { code: 'REVISION_CONFLICT' });
      const paths = selected.map(revision => join(root, `${id}.${revision}.wav`));
      for (const path of paths) { const info = await lstat(path); if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('Invalid recording revision entry.'); }
      cancelled(signal); await checkRoot();
      for (const path of paths) { await rm(path); changed = true; await onCheckpoint?.('revision-removed'); }
      const directory = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try { await directory.sync(); } finally { await directory.close(); }
      return Object.freeze({ removed: paths.length });
    } catch (error) {
      if (changed) throw Object.assign(Error('Revision cleanup is unconfirmed; refresh the revision list.', { cause: error }), { code: 'PRUNE_UNCERTAIN' });
      throw error;
    } finally {
      try { await release(); }
      catch (error) { if (changed) throw Object.assign(Error('Revision cleanup is unconfirmed; refresh the revision list.', { cause: error }), { code: 'PRUNE_UNCERTAIN' }); throw error; }
    }
  }
  async function save({ id, bytes, expected, signal } = {}) {
    if (!idOk(id) || !(bytes instanceof ArrayBuffer) || bytes.byteLength > maxFileBytes || !(expected === null || revisionOk(expected))) throw TypeError('Invalid protected recording save.');
    const snapshot = bytes.slice(0); inspectPcm16RecordingFile(snapshot); cancelled(signal); await checkRoot();
    const release = await acquireRecordingLock(root, stat, checkRoot);
    let temporary, revisionTemporary, committed = false;
    try {
      await onCheckpoint?.('locked'); cancelled(signal); await cleanInterruptedWrites();
      if (await head(id) !== expected) throw Object.assign(Error('Recording revision conflict.'), { code: 'REVISION_CONFLICT' });
      const data = Buffer.from(snapshot), revision = digest(data), target = join(root, `${id}.${revision}.wav`);
      let existing = false;
      try { const previous = await readRegular(target, maxFileBytes); if (digest(previous) !== revision) throw Error('Recording revision integrity mismatch.'); existing = true; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      let used = 0;
      for (const name of await readdir(root)) {
        if (name === '.write-lock') continue;
        const item = await lstat(join(root, name));
        if (!item.isFile() || item.isSymbolicLink() || item.nlink !== 1) throw Error('Unexpected protected store entry.');
        used += item.size;
      }
      if (used + (existing ? 0 : data.length) + 64 > maxStoreBytes) throw Error('Protected recording store capacity exceeded.');
      if (!existing) {
        revisionTemporary = join(root, `.revision-${randomBytes(24).toString('hex')}`);
        await writeExclusive(revisionTemporary, data); await onCheckpoint?.('revision-written'); cancelled(signal); await checkRoot();
        await rename(revisionTemporary, target); revisionTemporary = undefined;
      }
      cancelled(signal);
      temporary = join(root, `.head-${randomBytes(24).toString('hex')}`);
      await writeExclusive(temporary, Buffer.from(revision)); await onCheckpoint?.('head-written'); cancelled(signal); await checkRoot();
      await rename(temporary, join(root, `${id}.head`)); temporary = undefined; committed = true; await onCheckpoint?.('head-renamed');
      try {
        const dir = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        try { await dir.sync(); } finally { await dir.close(); }
      } catch (error) { throw Object.assign(Error('Recording commit durability is unconfirmed; reopen to reconcile.', { cause: error }), { code: 'COMMIT_UNCERTAIN' }); }
      return Object.freeze({ diskRevision: revision });
    } catch (error) {
      if (committed && error.code !== 'COMMIT_UNCERTAIN') throw Object.assign(Error('Recording commit is unconfirmed; reopen to reconcile.', { cause: error }), { code: 'COMMIT_UNCERTAIN' });
      throw error;
    } finally {
      try {
        try { await checkRoot(); if (temporary) await rm(temporary, { force: true }); if (revisionTemporary) await rm(revisionTemporary, { force: true }); }
        finally { await release(); }
      } catch (error) {
        if (committed) throw Object.assign(Error('Recording commit or cleanup is unconfirmed; reopen to reconcile.', { cause: error }), { code: 'COMMIT_UNCERTAIN' });
        throw error;
      }
    }
  }
  return Object.freeze({ createId: () => randomBytes(24).toString('hex'), list, load, save, revisions, prune });
}
