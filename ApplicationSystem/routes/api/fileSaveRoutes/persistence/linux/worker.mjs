// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/worker.mjs
// This module serves a single Linux persistence transaction after its launcher installs filesystem isolation. It exchanges operation results with the parent and keeps document snapshots private to the worker.
import readline from 'node:readline';
import fs from 'node:fs/promises';
import { localPersistenceAdapter } from './localAdapter.mjs';

let opened = null;
let snapshot = null;
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const pinned = key => {
  const value = process.env[key];
  if (!/^\d+$/.test(value || '')) throw Error('Missing persistence root descriptor');
  return `/proc/self/fd/${value}/.`;
};
const checkRoot = (actual, expected) => {
  if (actual !== expected) throw Object.assign(Error('Persistence root does not match worker configuration'), { code: 'EACCES' });
};
const checkPinned = async (fd, location) => {
  if (await fs.realpath(pinned(fd)) !== process.env[location]) {
    throw Object.assign(Error('Persistence root moved during the save'), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
  }
};

// Operations use the existing Linux descriptor and metadata implementation.
for await (const line of input) {
  try {
    const message = JSON.parse(line);
    let result;
    if (message.op === 'ready') result = true;
    else if (message.op === 'open') {
      checkRoot(message.root, process.env.NV_NOTEBOOK_ROOT);
      await checkPinned('NV_NOTEBOOK_FD', 'NV_NOTEBOOK_PATH');
      opened = await localPersistenceAdapter.openDocument(pinned('NV_NOTEBOOK_FD'), message.parts);
    }
    else if (message.op === 'read') {
      snapshot = await opened.read();
      result = snapshot ? { data: snapshot.data.toString('base64'), metadata: { uid: snapshot.stat.uid, gid: snapshot.stat.gid, mode: snapshot.stat.mode & 0o7777, attributes: snapshot.metadata } } : null;
    } else if (message.op === 'replace') await opened.replace(Buffer.from(message.data, 'base64'), message.metadata ? { stat: message.metadata, metadata: message.metadata.attributes } : snapshot, message.checkUnchanged ? snapshot : undefined, message.checkUnchanged);
    else if (message.op === 'backup') {
      checkRoot(message.root, process.env.NV_SETTINGS_ROOT);
      await checkPinned('NV_SETTINGS_FD', 'NV_SETTINGS_PATH');
      await checkPinned('NV_BACKUP_FD', 'NV_BACKUP_PATH');
      result = await localPersistenceAdapter.createBackup(message.root, message.name, Buffer.from(message.data, 'base64'), pinned('NV_BACKUP_FD'), message.metadata);
    } else if (message.op === 'readBackup') {
      checkRoot(message.root, process.env.NV_SETTINGS_ROOT);
      await checkPinned('NV_BACKUP_FD', 'NV_BACKUP_PATH');
      result = await localPersistenceAdapter.readBackup(message.root, message.name, pinned('NV_BACKUP_FD'));
    } else if (message.op === 'settings') {
      checkRoot(message.root, process.env.NV_SETTINGS_ROOT);
      await checkPinned('NV_SETTINGS_FD', 'NV_SETTINGS_PATH');
      result = await localPersistenceAdapter.readBackupSettings(pinned('NV_SETTINGS_FD'));
    } else if (message.op === 'prune') {
      checkRoot(message.root, process.env.NV_SETTINGS_ROOT);
      await checkPinned('NV_SETTINGS_FD', 'NV_SETTINGS_PATH');
      await checkPinned('NV_BACKUP_FD', 'NV_BACKUP_PATH');
      await localPersistenceAdapter.pruneBackups(message.root, message.cutoff, pinned('NV_BACKUP_FD'));
    }
    else if (message.op === 'close') { if (opened) await opened.close(); opened = null; }
    else throw Error('Invalid persistence worker operation');
    process.stdout.write(`${JSON.stringify({ id: message.id, result: result ?? null })}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ id: JSON.parse(line).id, error: error.message, code: error.code, operation: error.operation, reason: error.reason, osCode: error.osCode })}\n`);
  }
}
if (opened) await opened.close();
