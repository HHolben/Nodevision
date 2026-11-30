// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/externalChanges.test.mjs
// These tests exercise external document modifications against the production Notebook persistence coordinator and Linux worker. Disposable fixtures cover revision conflicts, backup ordering, and a change during save preparation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createNotebookPersistenceService } from './service.mjs';
import { linuxPersistenceAdapter } from './linux/adapter.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');

// External edits, deletion and recreation must conflict before a new backup is created.
test('external changes and competing sessions preserve the newer document', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-external-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const file = path.join(notebookRoot, 'doc.txt');
  const persist = createNotebookPersistenceService(linuxPersistenceAdapter);
  const save = (content, revision) => persist({ notebookRoot, userSettingsRoot, relativePath: 'doc.txt', content, expectedSha256: revision });
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot); await fs.writeFile(file, 'loaded');
    await fs.writeFile(file, 'external');
    await assert.rejects(save('unsaved', hash('loaded')), { code: 'REVISION_CONFLICT' });
    assert.equal(await fs.readFile(file, 'utf8'), 'external');
    const backups = path.join(userSettingsRoot, 'NotebookBackups');
    assert.deepEqual(await fs.readdir(backups), []);
    await fs.chmod(file, 0o600);
    const result = await save('authorized', hash('external'));
    assert.equal(await fs.readFile(result.backupPath, 'utf8'), 'external');
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    assert.equal((await linuxPersistenceAdapter.readBackup(userSettingsRoot, result.backupRelativePath)).metadata.mode & 0o777, 0o600);
    await assert.rejects(save('other session', hash('external')), { code: 'REVISION_CONFLICT' });
    await fs.unlink(file);
    await assert.rejects(save('unsaved', hash('authorized')), { code: 'REVISION_CONFLICT' });
    await fs.writeFile(file, 'recreated');
    await assert.rejects(save('unsaved', hash('authorized')), { code: 'REVISION_CONFLICT' });
    assert.equal(await fs.readFile(file, 'utf8'), 'recreated');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// Inject an ordinary external write after the first revision check and backup.
test('a change during preparation is rejected before replacement', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-external-late-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const file = path.join(notebookRoot, 'doc.txt');
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot); await fs.writeFile(file, 'loaded');
    const adapter = { ...linuxPersistenceAdapter, async openDocument(...args) {
      const opened = await linuxPersistenceAdapter.openDocument(...args);
      return { ...opened, async replace(...replaceArgs) { await fs.writeFile(file, 'external late'); return opened.replace(...replaceArgs); } };
    } };
    const persist = createNotebookPersistenceService(adapter);
    await assert.rejects(persist({ notebookRoot, userSettingsRoot, relativePath: 'doc.txt', content: 'unsaved', expectedSha256: hash('loaded') }), { code: 'REVISION_CONFLICT' });
    assert.equal(await fs.readFile(file, 'utf8'), 'external late');
    assert.deepEqual((await fs.readdir(notebookRoot)).filter(name => name.startsWith('.nodevision-save-')), []);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
