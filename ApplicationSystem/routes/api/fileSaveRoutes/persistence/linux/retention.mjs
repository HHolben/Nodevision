// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/retention.mjs
// This module applies Notebook backup retention through opened Linux directory descriptors. It ignores symbolic links and special files while removing expired regular recovery copies.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { NOTEBOOK_BACKUP_SETTINGS_FILENAME } from '../../notebookBackups.js';
import { entry, openDirectories } from './directories.mjs';

// Read settings without following a substituted settings-file link.
export async function readBackupSettings(root) {
  const opened = await openDirectories(root, []);
  let file;
  try {
    await opened.assertAnchored();
    file = await fs.open(entry(opened.directory, NOTEBOOK_BACKUP_SETTINGS_FILENAME), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!(await file.stat()).isFile()) throw Error('Invalid backup settings file');
    return await file.readFile('utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  } finally {
    if (file) await file.close();
    await opened.close();
  }
}

// Only descriptor-opened directories are traversed during retention cleanup.
async function prune(directory, cutoff) {
  for (const item of await fs.readdir(entry(directory, ''), { withFileTypes: true })) {
    const location = entry(directory, item.name);
    if (item.isDirectory()) {
      let child;
      try {
        child = await fs.open(location, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        await prune(child, cutoff);
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw error;
      } finally { if (child) await child.close(); }
    } else if (item.isFile()) {
      try {
        const stat = await fs.lstat(location);
        if (stat.isFile() && stat.mtimeMs < cutoff) await fs.unlink(location);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }
}

export async function pruneBackups(root, cutoff, storageRoot = null) {
  const opened = await openDirectories(storageRoot || root, storageRoot ? [] : ['NotebookBackups']);
  try { await opened.assertAnchored(); await prune(opened.directory, cutoff); }
  finally { await opened.close(); }
}
