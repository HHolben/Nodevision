// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.test.mjs
// The release is self-contained and integrity checks do not imply authenticity.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';

test('builds a bounded release, rejects modification and makes no authenticity claim', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'nv-release-test-')), root = join(temp, 'release');
  try {
    const manifest = await buildInstrumentationRelease(root); assert.equal(manifest.files.length, 36);
    const { createLinuxUsbTmcDescriptorOperations } = await import(pathToFileURL(join(root, 'ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs')));
    await assert.rejects(createLinuxUsbTmcDescriptorOperations().openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }), /deployment is not accepted/);
    const report = await verifyInstrumentationRelease(root); assert.equal(report.authenticity, 'unverified'); assert.equal(report.physicalEligible, false);
    const file = join(root, 'ApplicationSystem/Instrumentation/client/app.css'), original = await readFile(file);
    await writeFile(file, 'changed'); await assert.rejects(verifyInstrumentationRelease(root), /differs/); await writeFile(file, original);
    await symlink('/etc/passwd', join(root, 'unexpected')); await assert.rejects(verifyInstrumentationRelease(root), /symbolic link/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
