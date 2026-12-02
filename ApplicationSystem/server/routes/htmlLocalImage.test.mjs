// Nodevision/ApplicationSystem/server/routes/htmlLocalImage.test.mjs
// Verify bounded, cancellable reads reject symlinks and opened files outside the Notebook.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readLocalImage } from './htmlLocalImage.mjs';

test('local image reads enforce the resolved root, size and cancellation', async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-image-read-'));
  try {
    const root = path.join(parent, 'Notebook'), file = path.join(root, 'image.png'), other = path.join(parent, 'secret.png');
    await fs.mkdir(root); await fs.writeFile(file, 'image'); await fs.writeFile(other, 'secret');
    const signal = new AbortController().signal;
    assert.equal((await readLocalImage({ real: file, realRoot: root }, 5, signal)).toString(), 'image');
    await assert.rejects(readLocalImage({ real: file, realRoot: root }, 4, signal));
    const aborted = new AbortController(); aborted.abort();
    await assert.rejects(readLocalImage({ real: file, realRoot: root }, 5, aborted.signal));
    if (process.platform === 'linux') await assert.rejects(readLocalImage({ real: other, realRoot: root }, 10, signal));
    await fs.unlink(file); await fs.symlink(other, file);
    if (process.platform !== 'win32') await assert.rejects(readLocalImage({ real: file, realRoot: root }, 10, signal));
  } finally { await fs.rm(parent, { recursive: true, force: true }); }
});
