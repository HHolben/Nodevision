// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/localAdapter.mjs
// This module implements the Notebook persistence adapter with Linux descriptor paths and regular-file metadata operations. It confines operating-system-specific access to the adapter while exposing portable transaction operations to the service.
import { openDirectories } from './directories.mjs';
import { readDocument, replaceDocument } from './files.mjs';
import { createBackup, readBackup } from './backup.mjs';
import { readBackupSettings, pruneBackups } from './retention.mjs';

// The snapshot and replacement methods share the same opened parent directory.
export const localPersistenceAdapter = Object.freeze({
  async openDocument(notebookRoot, parts) {
    const opened = await openDirectories(notebookRoot, parts.slice(0, -1), true);
    const name = parts.at(-1);
    return {
      async read() { await opened.assertAnchored(); return readDocument(opened.directory, name); },
      async replace(data, snapshot, expected, checkUnchanged) { await opened.assertAnchored(); return replaceDocument(opened.directory, name, data, snapshot, expected, checkUnchanged); },
      close: opened.close,
    };
  },
  createBackup,
  readBackup,
  readBackupSettings,
  pruneBackups,
});
