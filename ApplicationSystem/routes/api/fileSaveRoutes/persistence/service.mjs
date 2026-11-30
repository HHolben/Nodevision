// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/service.mjs
// This module coordinates Notebook save transactions using per-path locks, document validation, revision checks, recovery copies, and a platform filesystem adapter. Authentication and request authorization remain the responsibility of the route middleware.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { withFileWriteLock } from '../conditionalWrite.mjs';
import { validateGraphicalHtmlSave } from '../../../../public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlSaveSafety.mjs';
import { components } from './paths.mjs';
import { backupName, emptyBackup, retentionCutoff } from './backupPolicy.mjs';
import { persistenceAdapterForPlatform } from './platform.mjs';
import { encodePayload } from './payload.mjs';

// Optional revision checks protect the current document before any backup or replacement.
function checkRevision(original, expectedSha256) {
  if (expectedSha256 === undefined) return;
  if (expectedSha256 !== null && !/^[a-f0-9]{64}$/.test(expectedSha256)) throw Object.assign(Error('Invalid source revision'), { code: 'REVISION_CONFLICT' });
  const revision = original ? createHash('sha256').update(original.data).digest('hex') : null;
  if (revision !== expectedSha256) throw Object.assign(Error('Source changed since editing began; reload or save a unique copy'), { code: 'REVISION_CONFLICT' });
}

// Revision comparisons and validation use the same snapshot that is backed up.
export function createNotebookPersistenceService(adapter) {
  return async function saveNotebookDocument({ notebookRoot, userSettingsRoot, relativePath, content, encoding, bom, editorKind, expectedSha256 }) {
    const parts = components(relativePath);
    const data = encodePayload({ content, encoding, bom });
    const key = path.join(path.resolve(notebookRoot), ...parts);
    return withFileWriteLock(key, async () => {
      const opened = await adapter.openDocument(notebookRoot, parts, { userSettingsRoot });
      try {
        const original = await opened.read();
        checkRevision(original, expectedSha256);
        if (editorKind === 'html-wysiwyg') {
          const encoded = String(encoding || 'utf8').toLowerCase();
          const html = encoded === 'base64' || encoded === 'binary' ? data.toString('utf8') : String(content ?? '');
          const validation = validateGraphicalHtmlSave({ path: relativePath, content: html, originalContent: original?.data.toString('utf8') || '' });
          if (!validation.ok) throw Object.assign(Error(validation.error), { code: validation.code, htmlValidation: true });
        }
        const backup = original ? await adapter.createBackup(userSettingsRoot, backupName(relativePath), original.data, original) : emptyBackup();
        await opened.replace(data, original, { checkUnchanged: expectedSha256 !== undefined });
        if (backup.backupPath) {
          try {
            const raw = await adapter.readBackupSettings(userSettingsRoot);
            await adapter.pruneBackups(userSettingsRoot, retentionCutoff(raw));
          } catch (error) { console.warn('Backup retention cleanup failed:', error); }
        }
        return { ...backup, revision: createHash('sha256').update(data).digest('hex') };
      } finally { await opened.close(); }
    });
  };
}

export function saveNotebookDocument(options) {
  return createNotebookPersistenceService(persistenceAdapterForPlatform())(options);
}

// Recovery uses the same destination lock and backup-before-replace ordering as saves.
export function createNotebookRecoveryService(adapter) {
  return async function recoverNotebookDocument({ notebookRoot, userSettingsRoot, relativePath, backupRelativePath, allowLegacy = false, expectedSha256 }) {
    const parts = components(relativePath);
    const key = path.join(path.resolve(notebookRoot), ...parts);
    return withFileWriteLock(key, async () => {
      const backup = await adapter.readBackup(userSettingsRoot, backupRelativePath);
      if (!backup.metadata && allowLegacy !== true) throw Object.assign(Error('Legacy backup has no original metadata; explicitly allow content-only recovery'), { code: 'PERSISTENCE_LEGACY_BACKUP' });
      const opened = await adapter.openDocument(notebookRoot, parts, { userSettingsRoot });
      try {
        const current = await opened.read();
        checkRevision(current, expectedSha256);
        if (current) await adapter.createBackup(userSettingsRoot, backupName(relativePath), current.data, current);
        await opened.replace(backup.data, backup.metadata ? { restoreMetadata: backup.metadata } : current, { checkUnchanged: expectedSha256 !== undefined });
        if (current) {
          try { await adapter.pruneBackups(userSettingsRoot, retentionCutoff(await adapter.readBackupSettings(userSettingsRoot))); }
          catch (error) { console.warn('Backup retention cleanup failed:', error); }
        }
        return { metadataRestored: Boolean(backup.metadata) };
      } finally { await opened.close(); }
    });
  };
}

export function recoverNotebookDocument(options) {
  return createNotebookRecoveryService(persistenceAdapterForPlatform())(options);
}
