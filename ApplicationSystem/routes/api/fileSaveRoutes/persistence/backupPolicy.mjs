// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/backupPolicy.mjs
// This module defines portable Notebook backup naming and retention policy. Platform adapters execute the resulting backup and pruning operations through their own filesystem protections.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { backupRelativePathForNotebookPath, DEFAULT_BACKUP_RETENTION_HOURS, sanitizeNotebookBackupSettings, NOTEBOOK_BACKUP_DIRNAME } from '../notebookBackups.js';

// Recovery names retain the original extension while avoiding collisions.
export function backupName(relativePath) {
  const parsed = path.posix.parse(backupRelativePathForNotebookPath(relativePath));
  return path.posix.join(parsed.dir, `${parsed.name}-nvmeta-v1-${randomUUID()}${parsed.ext}`);
}

export function emptyBackup() {
  return { backupPath: null, backupRelativePath: null, backupFolder: NOTEBOOK_BACKUP_DIRNAME };
}

// Invalid or missing settings use the existing default retention period.
export function retentionCutoff(raw, now = Date.now()) {
  let hours = DEFAULT_BACKUP_RETENTION_HOURS;
  try { if (raw !== null) hours = sanitizeNotebookBackupSettings(JSON.parse(raw)).retentionHours; }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  return now - hours * 3600000;
}
