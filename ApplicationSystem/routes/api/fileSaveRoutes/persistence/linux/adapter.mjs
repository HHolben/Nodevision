// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/adapter.mjs
// This module implements the portable Notebook persistence adapter using isolated Linux worker processes. It transfers document bytes through private pipes while leaving validation and revision policy in the coordinator.
import { startWorker } from './workerClient.mjs';

// Each short operation gets its own worker and fails if isolation is unavailable.
async function oneOperation(root, operation) {
  const worker = startWorker('', root);
  try { return await worker.request(operation); }
  finally { worker.close(); }
}

export const linuxPersistenceAdapter = Object.freeze({
  async openDocument(notebookRoot, parts, { userSettingsRoot }) {
    const worker = startWorker(notebookRoot, userSettingsRoot);
    try { await worker.request({ op: 'open', root: notebookRoot, parts }); }
    catch (error) { worker.close(); throw error; }
    return {
      async read() {
        const result = await worker.request({ op: 'read' });
        return result ? { data: Buffer.from(result.data, 'base64'), metadata: result.metadata } : null;
      },
      async replace(data, snapshot, options) { await worker.request({ op: 'replace', data: data.toString('base64'), metadata: snapshot?.restoreMetadata, checkUnchanged: options?.checkUnchanged }); },
      async close() { try { await worker.request({ op: 'close' }); } finally { worker.close(); } },
    };
  },
  createBackup(root, name, data, snapshot) { return oneOperation(root, { op: 'backup', root, name, data: data.toString('base64'), metadata: snapshot?.metadata }); },
  async readBackup(root, name) {
    const result = await oneOperation(root, { op: 'readBackup', root, name });
    return { data: Buffer.from(result.data, 'base64'), metadata: result.metadata };
  },
  readBackupSettings(root) { return oneOperation(root, { op: 'settings', root }); },
  pruneBackups(root, cutoff) { return oneOperation(root, { op: 'prune', root, cutoff }); },
});
