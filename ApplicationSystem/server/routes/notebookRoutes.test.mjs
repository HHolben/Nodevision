// Nodevision/ApplicationSystem/server/routes/notebookRoutes.test.mjs
// These integration tests verify authentication on Notebook listing routes using a disposable Notebook and actual HTTP requests. The fixture identity is injected so the test isolates route authorization from login behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerNotebookRoutes } from './notebookRoutes.mjs';

test('Notebook listings require an identity', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-list-auth-'));
  const notebookDir = path.join(temp, 'Notebook'); await fs.mkdir(notebookDir);
  await fs.writeFile(path.join(notebookDir, 'private.txt'), '[[target]]');
  const app = express();
  app.use((req, _res, next) => { req.identity = req.headers['x-test-identity'] ? { role: 'admin' } : null; next(); });
  registerNotebookRoutes(app, { notebookDir, userSettingsDir: path.join(temp, 'Settings') });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    for (const route of ['/api/topLevelNodes', '/api/list-directory', '/api/list-links']) {
      const url = `http://127.0.0.1:${server.address().port}${route}`;
      assert.equal((await fetch(url)).status, 401);
      const response = await fetch(url, { headers: { 'x-test-identity': 'yes' } });
      assert.equal(response.status, 200);
      assert.ok(Array.isArray(await response.json()));
    }
  } finally { await new Promise(resolve => server.close(resolve)); await fs.rm(temp, { recursive: true, force: true }); }
});
