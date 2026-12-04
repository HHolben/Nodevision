// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/files.mjs
// This module reads and replaces regular files through opened directory descriptors. Exclusive temporary files and explicit metadata handling reduce accidental data loss during Notebook saves.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { entry } from './directories.mjs';
import { readMetadata, applyMetadata } from './metadata.mjs';

// Refuse symbolic links, special files, and multiply linked documents.
export async function readDocument(directory, name) {
  let handle;
  try {
    handle = await fs.open(entry(directory, name), constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    error.operation ||= 'open_document';
    error.osCode ||= error.code;
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw Error('Notebook document must be a regular file with one link');
    return { data: await handle.readFile(), stat, metadata: await readMetadata(handle) };
  } catch (error) {
    error.operation ||= 'read_document';
    if (!error.osCode && /^E[A-Z0-9]+$/.test(error.code || '')) error.osCode = error.code;
    throw error;
  } finally { await handle.close(); }
}

// The caller receives an error if metadata cannot be preserved before replacement.
export async function replaceDocument(directory, name, data, original, expected, checkUnchanged = false) {
  const temporary = `.nodevision-save-${randomUUID()}.tmp`;
  const temporaryPath = entry(directory, temporary);
  let handle, operation = 'create_temporary';
  try {
    handle = await fs.open(temporaryPath, 'wx', original ? 0o600 : 0o666);
    if (original) {
      const current = await handle.stat();
      if (current.uid !== original.stat.uid || current.gid !== original.stat.gid) {
        try { await handle.chown(original.stat.uid, original.stat.gid); }
        catch (error) { throw Object.assign(Error('Cannot preserve document ownership; check filesystem permissions'), { code: 'PERSISTENCE_METADATA_UNAVAILABLE', operation: 'chown', reason: 'ownership', osCode: error.code }); }
      }
    }
    operation = 'write_temporary';
    await handle.writeFile(data);
    if (original) {
      try { await handle.chmod(original.stat.mode & 0o7777); }
      catch (error) { throw Object.assign(Error('Cannot preserve document permissions; check filesystem permissions'), { code: 'PERSISTENCE_METADATA_UNAVAILABLE', operation: 'chmod', reason: 'mode', osCode: error.code }); }
    }
    operation = 'apply_metadata';
    if (original) await applyMetadata(handle, original.metadata);
    if (original) {
      const restored = await handle.stat();
      if (restored.uid !== original.stat.uid || restored.gid !== original.stat.gid || (restored.mode & 0o7777) !== (original.stat.mode & 0o7777)) {
        throw Object.assign(Error('Cannot preserve document ownership and permissions; check filesystem support and permissions'), { code: 'PERSISTENCE_METADATA_UNAVAILABLE', operation: 'stat', reason: 'ownership_or_mode_mismatch' });
      }
    }
    operation = 'sync_temporary';
    await handle.sync();
    await handle.close();
    handle = null;
    if (checkUnchanged) {
      const current = await readDocument(directory, name);
      const attributesEqual = (a, b) => a === null || b === null ? a === b : Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => a[key] === b[key]);
      const same = !current && !expected || current && expected && current.data.equals(expected.data) && current.stat.uid === expected.stat.uid && current.stat.gid === expected.stat.gid && current.stat.mode === expected.stat.mode && attributesEqual(current.metadata, expected.metadata);
      if (!same) throw Object.assign(Error('Document changed while saving; keep your edits and save a copy or reload'), { code: 'REVISION_CONFLICT' });
    }
    operation = 'rename';
    await fs.rename(temporaryPath, entry(directory, name));
    operation = 'sync_directory';
    await directory.sync();
  } catch (error) {
    if (operation === 'sync_directory') throw Object.assign(Error('The save was replaced but could not be confirmed durable; reopen the document and check its contents.'), { code: 'PERSISTENCE_COMMIT_UNCERTAIN', operation, osCode: error.code });
    error.operation ||= operation;
    if (!error.osCode && /^E[A-Z0-9]+$/.test(error.code || '')) error.osCode = error.code;
    throw error;
  } finally {
    if (handle) await handle.close();
    await fs.unlink(temporaryPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}
