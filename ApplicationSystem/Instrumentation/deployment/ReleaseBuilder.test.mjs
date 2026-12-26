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
    const manifest = await buildInstrumentationRelease(root); assert.equal(manifest.files.length, 56);
    for (const path of ['ApplicationSystem/Instrumentation/TekAfg3102WorkerProtocol.mjs', 'ApplicationSystem/public/Instrumentation/TekAfg3102Waveform.mjs', 'ApplicationSystem/public/Instrumentation/TekAfg3102Capabilities.mjs']) assert.ok(manifest.files.some(entry => entry.path === path));
    assert.ok(manifest.files.some(entry => entry.path === 'ApplicationSystem/Instrumentation/deployment/NativeReleaseFiles.mjs'));
    assert.ok(manifest.files.some(entry => entry.path === 'ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.desktop'));
    assert.ok(manifest.files.some(entry => entry.path === 'docs/inst-014-fedora-review-checklist.md'));
    const tekBridge = await import(pathToFileURL(join(root, 'ApplicationSystem/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs')));
    assert.throws(() => tekBridge.createTekUsbTmcAcquisitionAdapter(), /trusted Tek endpoint/);
    const { createLinuxUsbTmcDescriptorOperations } = await import(pathToFileURL(join(root, 'ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs')));
    await assert.rejects(createLinuxUsbTmcDescriptorOperations().openDescriptor('/dev/usbtmc0', { noFollow: true, closeOnExec: true }), /deployment is not accepted/);
    const report = await verifyInstrumentationRelease(root); assert.equal(report.authenticity, 'unverified'); assert.equal(report.physicalEligible, false);
    const { inspectFedoraPreflight } = await import(pathToFileURL(join(root, 'ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs')));
    const preflight = await inspectFedoraPreflight({ release: root });
    assert.equal(preflight.physicalEligible, false); assert.equal(preflight.release.integrity.files, 56);
    assert.equal(typeof (await import(pathToFileURL(join(root, 'ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.mjs')))).verifySignedInstrumentationRelease, 'function');
    const file = join(root, 'ApplicationSystem/Instrumentation/client/app.css'), original = await readFile(file);
    await writeFile(file, 'changed'); await assert.rejects(verifyInstrumentationRelease(root), /differs/); await writeFile(file, original);
    const manifestPath = join(root, 'manifest.json'), manifestBytes = await readFile(manifestPath);
    await writeFile(manifestPath, Buffer.alloc(1024 * 1024 + 1)); await assert.rejects(verifyInstrumentationRelease(root), /limit/); await writeFile(manifestPath, manifestBytes);
    await symlink('/etc/passwd', join(root, 'unexpected')); await assert.rejects(verifyInstrumentationRelease(root), /symbolic link/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
