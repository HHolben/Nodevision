// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/recoveryRoute.test.mjs
// This integration test verifies that the production recovery handler is protected by the existing save guard. It exercises HTTP requests and isolated persistence against disposable Notebook and settings directories.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { notebookSaveGuard } from '../../../server/middleware/notebookSaveGuard.mjs';
import { createSaveHandler } from './saveHandler.mjs';
import { saveNotebookDocument } from './persistence/service.mjs';
import { createHash } from 'node:crypto';

// The fixture injects identity while retaining the real guard, handler, and persistence service.
test('recovery requires save authentication and restores through the HTTP handler', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-recovery-http-'));
  const notebookDir = path.join(root, 'Notebook'), userSettingsDir = path.join(root, 'Settings');
  await fs.mkdir(notebookDir); await fs.mkdir(userSettingsDir);
  await fs.writeFile(path.join(notebookDir, 'doc.txt'), 'before');
  const backup = await saveNotebookDocument({ notebookRoot: notebookDir, userSettingsRoot: userSettingsDir, relativePath: 'doc.txt', content: 'after' });
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { req.identity = req.headers['x-test-identity'] ? { role: 'admin' } : null; next(); });
  app.post('/api/save', notebookSaveGuard(notebookDir), createSaveHandler({ notebookDir, userSettingsDir }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const url = `http://127.0.0.1:${server.address().port}/api/save`;
    const body = JSON.stringify({ path: 'doc.txt', restoreBackup: backup.backupRelativePath });
    const anonymous = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    assert.equal(anonymous.status, 401);
    const digest = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-identity': 'yes' }, body: JSON.stringify({ path: '.nodevision-revision-probe', revisionBytes: Buffer.from('bytes').toString('base64') }) });
    assert.equal((await digest.json()).revision, createHash('sha256').update('bytes').digest('hex'));
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-identity': 'yes' }, body });
    assert.equal(response.status, 200); assert.equal((await response.json()).metadataRestored, true);
    assert.equal(await fs.readFile(path.join(notebookDir, 'doc.txt'), 'utf8'), 'before');
  } finally { await new Promise(resolve => server.close(resolve)); await fs.rm(root, { recursive: true, force: true }); }
});
