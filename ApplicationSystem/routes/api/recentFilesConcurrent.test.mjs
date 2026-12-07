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
      method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ operation:'record', entry:{ path:`file-${index}.txt`, editedAt:index } }),
    })));
    assert.deepEqual(responses.map(response => response.status), Array(20).fill(200));
    const dir = path.join(root, 'RecentFiles');
    const manifest = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(new Set(manifest.files.map(entry => entry.path)), new Set(Array.from({ length:20 }, (_, index) => `file-${index}.txt`)));
    const clear = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ files:[] }) });
    assert.equal(clear.status, 200);
    const concurrent = await Promise.all([
      fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ operation:'record', entry:{ path:'new.txt' } }) }),
      fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ operation:'merge', files:[{ path:'legacy.txt' }] }) }),
    ]);
    assert.deepEqual(concurrent.map(response => response.status), [200, 200]);
    assert.deepEqual(new Set(JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')).files.map(entry => entry.path)), new Set(['new.txt', 'legacy.txt']));
    const unknown = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ operation:'unknown' }) });
    assert.equal(unknown.status, 400);
    assert.deepEqual(new Set(JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')).files.map(entry => entry.path)), new Set(['new.txt', 'legacy.txt']));
    assert.deepEqual(await fs.readdir(dir), ['manifest.json']);
    await fs.rm(path.join(dir, 'manifest.json'));
    await fs.mkdir(path.join(dir, 'manifest.json'));
    const failed = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ files:[] }) });
    assert.equal(failed.status, 500);
    assert.deepEqual(await fs.readdir(dir), ['manifest.json']);
    await fs.rm(path.join(dir, 'manifest.json'), { recursive:true });
    const recovered = await fetch(url, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ operation:'record', entry:{ path:'recovered.txt' } }) });
    assert.equal(recovered.status, 200);
    assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')).files[0].path, 'recovered.txt');
  } finally {
    Date.now = now; server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive:true, force:true });
  }
});
