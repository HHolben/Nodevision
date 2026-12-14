// Nodevision/scripts/inst021-p2/workspace-safety.test.mjs
// Ensure browser qualification cannot be pointed at a linked or shared Notebook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertDisposableWorkspace, readInterruptedWav } from './workspace-safety.mjs';

test('only a private, unlinked temporary workspace is accepted', async () => {
  const root = await mkdtemp('/tmp/nv-p2-workspace-'), outside = await mkdtemp('/tmp/nv-p2-outside-');
  try {
    const notebook = join(root, 'Notebook'); await mkdir(notebook, { mode: 0o700 });
    await assertDisposableWorkspace(root);
    const name = 'p2-negative-workspace-interruption-1234567890123.wav';
    await writeFile(join(notebook, name), 'fixture');
    assert.equal((await readInterruptedWav(root, name)).bytes.toString(), 'fixture');
    await assert.rejects(readInterruptedWav(root, '../outside.wav'));
    await chmod(notebook, 0o755); await assert.rejects(assertDisposableWorkspace(root));
    await rm(notebook, { recursive: true }); await symlink(outside, notebook);
    await assert.rejects(assertDisposableWorkspace(root));
    await assert.rejects(assertDisposableWorkspace('/tmp/nv-p2-workspace-other/inner'));
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); }
});
