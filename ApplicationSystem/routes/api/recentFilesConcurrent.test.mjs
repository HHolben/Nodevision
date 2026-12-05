// Nodevision/ApplicationSystem/routes/api/recentFilesConcurrent.test.mjs
// This test verifies concurrent recent-file manifest writes use independent temporary files and remain parseable.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import createRecentFilesRouter from './recentFiles.js';

test('simultaneous writes in the same millisecond do not collide', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-r1-recent-'));
  const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { id:'test' }; next(); });
  app.use('/api', createRecentFilesRouter({ userDataDir:root }));
  const server = http.createServer(app); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const now = Date.now; Date.now = () => 1000000000000;
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/recent-files/manifest`;
    const responses = await Promise.all(Array.from({ length:20 }, (_, index) => fetch(url, {
      method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ files:[{ path:`file-${index}.txt` }] }),
    })));
    assert.deepEqual(responses.map(response => response.status), Array(20).fill(200));
    const dir = path.join(root, 'RecentFiles');
    assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')).files.length, 1);
    assert.deepEqual(await fs.readdir(dir), ['manifest.json']);
  } finally {
    Date.now = now; server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive:true, force:true });
  }
});
