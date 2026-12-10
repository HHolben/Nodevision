// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.test.mjs
// These checks use disposable files and do not modify system policy or privileged paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectPrivateDirectory, readPrivateFile, readRootControlledFile } from './PhysicalTrustedFiles.mjs';

test('private review files reject links, permissive modes and untrusted root paths', async () => {
  const directory = await mkdtemp('/tmp/nv-physical-policy-'), uid = process.getuid();
  try {
    await writeFile(join(directory, 'review'), 'fixture', { mode: 0o600 });
    assert.equal((await readPrivateFile(directory, 'review', uid, 64)).toString(), 'fixture');
    await assert.rejects(readPrivateFile(directory, '../review', uid, 64));
    await symlink(join(directory, 'review'), join(directory, 'link')); await assert.rejects(readPrivateFile(directory, 'link', uid, 64));
    await chmod(join(directory, 'review'), 0o644); await assert.rejects(readPrivateFile(directory, 'review', uid, 64));
    await chmod(directory, 0o755); await assert.rejects(inspectPrivateDirectory(directory, uid));
    await assert.rejects(readRootControlledFile(join(directory, 'review'), 64));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
