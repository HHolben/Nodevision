// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.test.mjs
// Disposable keys and staging files verify packaging; no installation or physical device is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { buildPhysicalInstrumentationRelease, buildPhysicalNativeInstrumentationRelease } from './PhysicalReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';
import { verifySignedInstrumentationRelease } from './SignedReleaseVerifier.mjs';

test('physical candidate is a distinct signed layout and cannot be mistaken for the simulation release', async () => {
  const temp = await mkdtemp('/tmp/nv-physical-release-'), release = join(temp, 'release');
  try {
    const manifest = await buildPhysicalInstrumentationRelease(release);
    assert.equal(manifest.purpose, 'physical-candidate');
    assert.ok(manifest.files.some(entry => entry.path === 'ApplicationSystem/Instrumentation/deployment/PhysicalUsbAudioPolicy.mjs'));
    assert.equal((await verifyInstrumentationRelease(release, { purpose: 'physical-candidate' })).physicalEligible, false);
    await assert.rejects(verifyInstrumentationRelease(release), /layout/);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519'), key = Buffer.from(publicKey.export({ type: 'spki', format: 'pem' }));
    const pin = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
    const bytes = await readFile(join(release, 'manifest.json')), signature = sign(null, bytes, privateKey);
    const signed = await verifySignedInstrumentationRelease({ release, publicKey: key, signature, expectedKeySha256: pin, purpose: 'physical-candidate' });
    assert.equal(signed.signature, 'valid-at-check'); assert.equal(signed.physicalEligible, false);
    const launcher = join(release, 'ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs');
    await assert.rejects(promisify(execFile)(process.execPath, [launcher, '--force'], { timeout: 5000, env: { PATH: '/usr/bin:/bin', LANG: 'C' } }), error => error.code !== 0 && /clean, unprivileged Linux process/.test(error.stderr));
    await writeFile(join(release, 'ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs'), 'changed');
    await assert.rejects(verifySignedInstrumentationRelease({ release, publicKey: key, signature, expectedKeySha256: pin, purpose: 'physical-candidate' }), /differs/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('native candidate includes its import graph and workers in a separately signed layout', async () => {
  const temp = await mkdtemp('/tmp/nv-native-release-'), release = join(temp, 'release');
  try {
    const manifest = await buildPhysicalNativeInstrumentationRelease(release);
    assert.equal(manifest.purpose, 'physical-native-candidate');
    for (const path of ['ApplicationSystem/Instrumentation/native/LinuxProtectedNativeConnection.mjs', 'ApplicationSystem/Instrumentation/native/LinuxProtectedNativeClient.mjs', 'ApplicationSystem/Instrumentation/native/LinuxProtectedNativeServer.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/NativeDevelopmentPreflight.mjs', 'ApplicationSystem/Instrumentation/native/LinuxSocketPeer.py', 'scripts/instrumentation/microphone_reference.py', 'scripts/instrumentation/portaudio_stream_worker.py', 'ApplicationSystem/Instrumentation/deployment/udev/70-nodevision-tektronix.rules.template']) assert.ok(manifest.files.some(entry => entry.path === path), path);
    const probe = join(release, 'ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs');
    await assert.rejects(promisify(execFile)(process.execPath, [probe, '--force'], { timeout: 5000, env: { PATH: '/usr/bin:/bin', LANG: 'C' } }), error => error.code !== 0 && /clean, unprivileged Linux process/.test(error.stderr));
    const client = await import(pathToFileURL(join(release, 'ApplicationSystem/Instrumentation/native/LinuxProtectedNativeClient.mjs')));
    assert.throws(() => client.createLinuxProtectedNativeClient(), /verified protected/);
    assert.equal((await verifyInstrumentationRelease(release, { purpose: 'physical-native-candidate' })).files, manifest.files.length);
    await assert.rejects(verifyInstrumentationRelease(release, { purpose: 'physical-candidate' }), /layout/);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519'), key = Buffer.from(publicKey.export({ type: 'spki', format: 'pem' }));
    const pin = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex'), bytes = await readFile(join(release, 'manifest.json'));
    const signature = sign(null, bytes, privateKey);
    assert.equal((await verifySignedInstrumentationRelease({ release, publicKey: key, signature, expectedKeySha256: pin, purpose: 'physical-native-candidate' })).signature, 'valid-at-check');
    await writeFile(join(release, 'scripts/instrumentation/portaudio_stream_worker.py'), 'changed');
    await assert.rejects(verifySignedInstrumentationRelease({ release, publicKey: key, signature, expectedKeySha256: pin, purpose: 'physical-native-candidate' }), /differs/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
