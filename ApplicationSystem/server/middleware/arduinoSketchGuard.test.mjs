// Nodevision/ApplicationSystem/server/middleware/arduinoSketchGuard.test.mjs
// This module tests Arduino sketch path containment and symlink rejection without running Arduino tools or opening devices.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { arduinoSketchGuard, arduinoLibraryNameGuard } from './arduinoSketchGuard.mjs';

async function invoke(root, filePath) {
  let allowed = false;
  const res = { code: 0, status(code) { this.code = code; return this; }, json() { return this; } };
  await arduinoSketchGuard(root)({ method: 'POST', body: { filePath } }, res, () => { allowed = true; });
  return { allowed, code: res.code };
}

test('sketch guard rejects traversal and symlink escapes while allowing a real notebook sketch', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'dms-sketch-'));
  try {
    const root = path.join(temp, 'Notebook'); const outside = path.join(temp, 'outside');
    await fs.mkdir(root); await fs.mkdir(outside);
    await fs.writeFile(path.join(root, 'safe.ino'), ''); await fs.writeFile(path.join(outside, 'outside.ino'), '');
    await fs.symlink(outside, path.join(root, 'link'));
    assert.equal((await invoke(root, 'safe.ino')).allowed, true);
    assert.equal((await invoke(root, '../outside/outside.ino')).allowed, false);
    assert.equal((await invoke(root, 'link/outside.ino')).allowed, false);
    assert.equal((await invoke(root, 'missing.ino')).allowed, false);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});


test('library names cannot be interpreted as command options', () => {
  const response = { code: 0, status(code) { this.code = code; return this; }, json() { return this; } };
  let calls = 0;
  arduinoLibraryNameGuard({ method: 'POST', body: { name: '--help' } }, response, () => { calls++; });
  assert.equal(response.code, 400); assert.equal(calls, 0);
  arduinoLibraryNameGuard({ method: 'POST', body: { name: 'ArduinoJson' } }, response, () => { calls++; });
  assert.equal(calls, 1);
});
