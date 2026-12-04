// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/backup.mjs
// This module writes uniquely named recovery copies beneath the settings backup directory using opened directory descriptors. A completed backup contains the exact bytes read for the current save transaction.
import fs from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { NOTEBOOK_BACKUP_DIRNAME } from '../../notebookBackups.js';
import { components } from '../paths.mjs';
import { entry, openDirectories } from './directories.mjs';
import { writeBackupMetadata, readBackupMetadata } from './metadata.mjs';

// A backup is exclusive and durable before document replacement begins.
export async function createBackup(userSettingsRoot, backupRelativePath, data, storageRoot = null, metadata = null) {
  if (!storageRoot) await fs.mkdir(userSettingsRoot, { recursive: true });
  const parts = components(backupRelativePath, { stripNotebookPrefix: false });
  const opened = await openDirectories(storageRoot || userSettingsRoot, [...(storageRoot ? [] : [NOTEBOOK_BACKUP_DIRNAME]), ...parts.slice(0, -1)], true);
  const backupPath = path.join(userSettingsRoot, NOTEBOOK_BACKUP_DIRNAME, backupRelativePath);
  let handle;
  let created = false;
  try {
    await opened.assertAnchored();
    handle = await fs.open(entry(opened.directory, parts.at(-1)), 'wx', 0o600);
    created = true;
    await handle.writeFile(data);
    if (metadata) await writeBackupMetadata(handle, { version: 1, digest: digest(data, metadata), metadata });
    await handle.sync();
    await handle.close();
    handle = null;
    await opened.directory.sync();
    return { backupPath, backupRelativePath, backupFolder: NOTEBOOK_BACKUP_DIRNAME };
  } catch (error) {
    if (handle) await handle.close();
    if (created) await fs.unlink(entry(opened.directory, parts.at(-1))).catch(() => {});
    throw error;
  } finally { await opened.close(); }
}

// A marked backup must have a valid metadata record and matching content digest.
export async function readBackup(root, name, storageRoot) {
  const parts = components(name, { stripNotebookPrefix: false });
  const opened = await openDirectories(storageRoot, parts.slice(0, -1));
  let handle;
  try {
    await opened.assertAnchored();
    handle = await fs.open(entry(opened.directory, parts.at(-1)), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw Error('Invalid recovery backup');
    const data = await handle.readFile();
    let metadata = null;
    if (/-nvmeta-v1-[0-9a-f-]{36}(?:\.|$)/.test(parts.at(-1))) {
      let record;
      try { record = await readBackupMetadata(handle); } catch { throw invalidBackup(); }
      if (!validRecord(record, data)) throw invalidBackup();
      metadata = record.metadata;
    }
    return { data: data.toString('base64'), metadata };
  } finally { if (handle) await handle.close(); await opened.close(); }
}

function invalidBackup() {
  return Object.assign(Error('Backup metadata is missing or invalid; choose an intact backup'), { code: 'PERSISTENCE_BACKUP_INVALID' });
}

function digest(data, metadata) {
  return createHash('sha256').update(data).update('\0').update(JSON.stringify(metadata)).digest('hex');
}

// Stored metadata is untrusted: allow only the Linux formats the writer supports.
function validRecord(record, data) {
  if (!record || record.version !== 1 || !record.metadata || typeof record.metadata !== 'object' || record.digest !== digest(data, record.metadata)) return false;
  const m = record.metadata;
  if (!m || !Number.isInteger(m.uid) || m.uid < 0 || m.uid >= 0xffffffff || !Number.isInteger(m.gid) || m.gid < 0 || m.gid >= 0xffffffff || !Number.isInteger(m.mode) || m.mode < 0 || m.mode > 0o7777) return false;
  if (m.attributes === null) return true;
  if (!m.attributes || typeof m.attributes !== 'object' || Array.isArray(m.attributes)) return false;
  return Object.entries(m.attributes).every(([name, value]) => (name.startsWith('user.') || name === 'system.posix_acl_access' || name === 'security.selinux') && typeof value === 'string' && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value));
}
