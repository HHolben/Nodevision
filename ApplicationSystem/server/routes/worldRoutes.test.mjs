// Nodevision/ApplicationSystem/server/routes/worldRoutes.test.mjs
// These tests exercise the world loading route with disposable Notebook files and verify that parsed definitions and revision tokens originate from the same binary document response.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerWorldRoutes } from './worldRoutes.mjs';

// Include a byte-order mark to distinguish original bytes from decoded text.
test('world load reports the digest of the bytes used to parse the definition', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-world-revision-'));
  const file = path.join(root, 'world.html');
  const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('<script id="nodevision-metaworld" type="application/json">{"name":"Original","objects":[]}</script>')]);
  await fs.writeFile(file, bytes);
  const app = express();
  app.use(express.json());
  registerWorldRoutes(app, { notebookDir: root });
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const load = async () => fetch(`http://127.0.0.1:${server.address().port}/api/load-world`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ worldPath: 'world.html' }),
    });
    const response = await load();
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.worldDefinition.name, 'Original');
    assert.equal(result.revision, createHash('sha256').update(bytes).digest('hex'));
    const replacement = Buffer.from('<script id="nodevision-metaworld" type="application/json">{"name":"External","objects":[]}</script>');
    await fs.writeFile(file, replacement);
    const changed = await (await load()).json();
    assert.equal(changed.worldDefinition.name, 'External');
    assert.equal(changed.revision, createHash('sha256').update(replacement).digest('hex'));
    assert.notEqual(changed.revision, result.revision);
    await fs.writeFile(file, '<html><body>Default</body></html>');
    const fallback = await (await load()).json();
    assert.ok(fallback.worldDefinition);
    assert.equal(fallback.revision, createHash('sha256').update('<html><body>Default</body></html>').digest('hex'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});
