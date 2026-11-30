// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/adapterContract.test.mjs
// This module defines reusable behavioral tests for Notebook persistence adapters using disposable filesystem fixtures. Adapter implementations can register the same transaction checks on their supported operating systems.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createNotebookPersistenceService, createNotebookRecoveryService } from './service.mjs';

// A platform registers its adapter to exercise the portable production coordinator.
export function registerPersistenceContract(name, adapter) {
  test(`${name}: shared persistence contract`, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-adapter-'));
    const notebookRoot = path.join(root, 'Notebook');
    const userSettingsRoot = path.join(root, 'UserSettings');
    const persist = createNotebookPersistenceService(adapter);
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    const save = (content, options = {}) => persist({ notebookRoot, userSettingsRoot, relativePath: 'pages/doc.html', content, ...options });
    const hash = text => createHash('sha256').update(text).digest('hex');
    try {
      const created = await save('first', { expectedSha256: null });
      assert.equal(created.backupPath, null);
      const result = await save('second', { expectedSha256: hash('first') });
      assert.equal(await fs.readFile(result.backupPath, 'utf8'), 'first');
      const recover = createNotebookRecoveryService(adapter);
      const recovered = await recover({ notebookRoot, userSettingsRoot, relativePath: 'recovered.html', backupRelativePath: result.backupRelativePath });
      assert.equal(recovered.metadataRestored, true);
      assert.equal(await fs.readFile(path.join(notebookRoot, 'recovered.html'), 'utf8'), 'first');
      const before = await fs.readdir(path.dirname(result.backupPath));
      await assert.rejects(save('stale', { expectedSha256: hash('first') }), { code: 'REVISION_CONFLICT' });
      assert.deepEqual(await fs.readdir(path.dirname(result.backupPath)), before);
      const outcomes = await Promise.allSettled([save('third', { expectedSha256: hash('second') }), save('fourth', { expectedSha256: hash('second') })]);
      assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
      assert.equal(outcomes.filter(item => item.status === 'rejected' && item.reason.code === 'REVISION_CONFLICT').length, 1);
      const documentPath = path.join(notebookRoot, 'pages/doc.html');
      const beforeFailure = await fs.readFile(documentPath, 'utf8');
      const failing = createNotebookPersistenceService({ ...adapter, async createBackup() { throw Error('injected backup failure'); } });
      await assert.rejects(failing({ notebookRoot, userSettingsRoot, relativePath: 'pages/doc.html', content: 'not written' }), /injected backup failure/);
      assert.equal(await fs.readFile(documentPath, 'utf8'), beforeFailure);
      const failingReplacement = createNotebookPersistenceService({
        ...adapter,
        async openDocument(...args) {
          const opened = await adapter.openDocument(...args);
          return { ...opened, async replace() { throw Error('injected replacement failure'); } };
        },
      });
      await assert.rejects(failingReplacement({ notebookRoot, userSettingsRoot, relativePath: 'pages/doc.html', content: 'not written' }), /injected replacement failure/);
      assert.equal(await fs.readFile(documentPath, 'utf8'), beforeFailure);
      const backupsAfterFailure = await fs.readdir(path.dirname(result.backupPath));
      assert.ok(backupsAfterFailure.length > before.length);
      await assert.rejects(save('invalid html', { editorKind: 'html-wysiwyg' }), { code: 'HTML_WYSIWYG_INVALID_SERIALIZATION' });
      assert.equal(await fs.readFile(documentPath, 'utf8'), beforeFailure);
      await persist({ notebookRoot, userSettingsRoot, relativePath: 'restore.html', content: await fs.readFile(result.backupPath, 'utf8') });
      assert.equal(await fs.readFile(path.join(notebookRoot, 'restore.html'), 'utf8'), 'first');
      const bytes = Buffer.from([0, 77, 84, 104, 100, 255]);
      await persist({ notebookRoot, userSettingsRoot, relativePath: 'score.mid', encoding: 'base64', content: bytes.toString('base64') });
      assert.deepEqual(await fs.readFile(path.join(notebookRoot, 'score.mid')), bytes);
      await assert.rejects(persist({ notebookRoot, userSettingsRoot, relativePath: '../escape', content: 'x' }));
    } finally { await fs.rm(root, { recursive: true, force: true }); }
  });
}
