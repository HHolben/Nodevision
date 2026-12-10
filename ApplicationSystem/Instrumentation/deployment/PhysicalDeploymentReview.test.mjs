// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentReview.test.mjs
// Disposable keys and synthetic evidence exercise review binding; no deployment is accepted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { verifyPhysicalDeploymentReview } from './PhysicalDeploymentReview.mjs';

test('signed reviews bind the identity, session, release and independently named evidence', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519'), key = publicKey.export({ type: 'spki', format: 'pem' });
  const pin = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex'), now = 1000000;
  const review = { version: 1, purpose: 'physical-microphone', bootId: '12345678-1234-1234-1234-123456789abc', sessionId: 'c42', protectedUid: 1001, ordinaryUid: 1000,
    manifestSha256: 'a'.repeat(64), nodeSha256: 'b'.repeat(64), browserSha256: 'c'.repeat(64), pythonSha256: 'f'.repeat(64), runtimeSha256: 'e'.repeat(64), issuedAt: now - 100, expiresAt: now + 100,
    evidence: Object.fromEntries(['release', 'dependencies', 'identity', 'process-ipc', 'display', 'audio', 'portal', 'selinux', 'storage', 'device-policy', 'launcher', 'cleanup'].map(name => [name, 'd'.repeat(64)])) };
  const expected = Object.fromEntries(['bootId', 'sessionId', 'protectedUid', 'ordinaryUid', 'manifestSha256', 'nodeSha256', 'browserSha256', 'pythonSha256', 'runtimeSha256'].map(name => [name, review[name]]));
  const args = value => { const document = Buffer.from(JSON.stringify(value)); return { document, signature: sign(null, document, privateKey), publicKey: Buffer.from(key), pinnedKeySha256: pin, expected, now }; };
  assert.equal(verifyPhysicalDeploymentReview(args(review)).status, 'signed-review-matches');
  for (const field of Object.keys(expected)) assert.throws(() => verifyPhysicalDeploymentReview({ ...args(review), expected: { ...expected, [field]: 'wrong' } }), /does not match/);
  assert.throws(() => verifyPhysicalDeploymentReview({ ...args(review), pinnedKeySha256: '0'.repeat(64) }), /signature or independently pinned/);
  const bad = args(review); bad.signature[0] ^= 1; assert.throws(() => verifyPhysicalDeploymentReview(bad), /signature or independently pinned/);
  assert.throws(() => verifyPhysicalDeploymentReview(args({ ...review, expiresAt: now })), /expired/);
  assert.throws(() => verifyPhysicalDeploymentReview(args({ ...review, expiresAt: now + 8 * 60 * 60 * 1000 })), /expired/);
  const evidence = { ...review.evidence }; delete evidence.audio; assert.throws(() => verifyPhysicalDeploymentReview(args({ ...review, evidence })), /incomplete/);
  assert.throws(() => verifyPhysicalDeploymentReview(args({ ...review, ordinaryUid: review.protectedUid })), /incomplete/);
});
