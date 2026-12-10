// Nodevision/ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.test.mjs
// Sign only disposable synthetic releases; a passing signature never grants physical access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';
import { verifySignedInstrumentationRelease } from './SignedReleaseVerifier.mjs';

test('independently pinned signing key detects a changed manifest, file or signature', async () => {
  const temp = await mkdtemp('/tmp/nv-signed-release-'), release = join(temp, 'release');
  try {
    await buildInstrumentationRelease(release);
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const key = publicKey.export({ type: 'spki', format: 'pem' }), manifestPath = join(release, 'manifest.json');
    const manifest = await readFile(manifestPath), signature = sign(null, manifest, privateKey);
    const pin = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
    const args = { release, publicKey: Buffer.from(key), signature, expectedKeySha256: pin };
    const report = await verifySignedInstrumentationRelease(args);
    assert.equal(report.signature, 'valid-at-check'); assert.equal(report.physicalEligible, false); assert.equal(report.consistency.authenticity, 'unverified');
    await assert.rejects(verifySignedInstrumentationRelease({ ...args, expectedKeySha256: '0'.repeat(64) }), /fingerprint/);
    const badSignature = Buffer.from(signature); badSignature[0] ^= 1;
    await assert.rejects(verifySignedInstrumentationRelease({ ...args, signature: badSignature }), /signature is invalid/);
    await writeFile(manifestPath, Buffer.concat([manifest, Buffer.from(' ')]));
    await assert.rejects(verifySignedInstrumentationRelease(args), /signature is invalid/); await writeFile(manifestPath, manifest);
    await writeFile(join(temp, 'manifest-copy'), manifest); await rm(manifestPath); await symlink(join(temp, 'manifest-copy'), manifestPath);
    await assert.rejects(verifySignedInstrumentationRelease(args)); await rm(manifestPath); await writeFile(manifestPath, manifest);
    await writeFile(join(release, 'ApplicationSystem/Instrumentation/client/app.css'), 'modified');
    await assert.rejects(verifySignedInstrumentationRelease(args), /differs/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
