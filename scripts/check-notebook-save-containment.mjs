// Nodevision/scripts/check-notebook-save-containment.mjs
// This diagnostic reproduces a directory substitution between the production save guard and production writer using only disposable files. It exits unsuccessfully if the write escapes the Notebook.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { notebookSaveGuard } from '../ApplicationSystem/server/middleware/notebookSaveGuard.mjs';
import { guardedWrite } from '../ApplicationSystem/routes/api/fileSaveRoutes/conditionalWrite.mjs';

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-save-containment-'));
try {
  const root = path.join(temp, 'Notebook'), inside = path.join(root, 'folder'), outside = path.join(temp, 'outside');
  await fs.mkdir(inside, { recursive: true });
  await fs.mkdir(outside);
  const response = { status(code) { this.code = code; return this; }, json() { return this; } };
  let allowed = false;
  await notebookSaveGuard(root)({ identity: { id: 'test' }, body: { path: 'folder/file.txt' } }, response, () => { allowed = true; });
  assert.equal(allowed, true, 'Fixture should initially pass the production guard');
  await fs.rename(inside, path.join(root, 'moved'));
  await fs.symlink(outside, inside);
  try { await guardedWrite({ filePath: path.join(inside, 'file.txt'), content: 'probe' }); } catch {}
  const escaped = await fs.stat(path.join(outside, 'file.txt')).then(() => true, error => {
    if (error.code === 'ENOENT') return false;
    throw error;
  });
  assert.equal(escaped, false, 'Production save wrote outside the Notebook after directory substitution');
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
