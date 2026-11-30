// Nodevision/ApplicationSystem/server/middleware/notebookSaveGuard.test.mjs
// These tests exercise authentication and Notebook containment for the save middleware with disposable directories and both internal and external symbolic links.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { notebookSaveGuard } from './notebookSaveGuard.mjs';

test('save guard requires identity and rejects existing paths that resolve outside the Notebook', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-save-guard-'));
  try {
    const root = path.join(temp, 'Notebook'), outside = path.join(temp, 'outside');
    await fs.mkdir(root); await fs.mkdir(outside); await fs.mkdir(path.join(root, 'inside'));
    await fs.symlink(outside, path.join(root, 'escape'));
    await fs.symlink(path.join(root, 'inside'), path.join(root, 'alias'));
    const guard = notebookSaveGuard(root);
    async function check(value, identity = {}) {
      const response = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      let passed = false;
      await guard({ identity, body: { path: value } }, response, () => { passed = true; });
      return { passed, code: response.code };
    }
    assert.deepEqual(await check('file.html', null), { passed: false, code: 401 });
    assert.equal((await check('escape/file.html')).code, 403);
    assert.equal((await check('escape/new/future.html')).code, 403);
    assert.equal((await check('alias/new/future.html')).passed, true);
    assert.equal((await check('new/future.html')).passed, true);
    assert.equal((await check('bad\0name')).code, 400);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
