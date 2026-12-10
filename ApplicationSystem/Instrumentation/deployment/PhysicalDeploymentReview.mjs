// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentReview.mjs
// Verify an administrator's signed, session-bound review; this alone never authorizes a physical launch.
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';

const checks = Object.freeze(['release', 'dependencies', 'identity', 'process-ipc', 'display', 'audio', 'portal', 'selinux', 'storage', 'device-policy', 'launcher', 'cleanup']);
const keys = Object.freeze(['version', 'purpose', 'bootId', 'sessionId', 'protectedUid', 'ordinaryUid', 'manifestSha256', 'nodeSha256', 'browserSha256', 'pythonSha256', 'runtimeSha256', 'issuedAt', 'expiresAt', 'evidence']);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));

export function verifyPhysicalDeploymentReview({ document, signature, publicKey, pinnedKeySha256, expected, now = Date.now() } = {}) {
  if (!(document instanceof Uint8Array) || document.length < 1 || document.length > 16384 || !(signature instanceof Uint8Array) || signature.length !== 64 ||
      !(publicKey instanceof Uint8Array) || publicKey.length < 1 || publicKey.length > 4096 || !hash(pinnedKeySha256) || !Number.isSafeInteger(now) || !expected || typeof expected !== 'object') throw TypeError('Invalid deployment review input.');
  let key;
  try { key = createPublicKey(Buffer.from(publicKey)); } catch { throw Error('Invalid deployment review key.'); }
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Deployment review requires an Ed25519 public key.');
  const fingerprint = createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest();
  if (!timingSafeEqual(fingerprint, Buffer.from(pinnedKeySha256, 'hex')) || !verify(null, document, key, signature)) throw Error('Deployment review signature or independently pinned key is invalid.');
  let review;
  try { review = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(document)); } catch { throw Error('Invalid deployment review encoding.'); }
  if (!exact(review, keys) || review.version !== 1 || review.purpose !== 'physical-microphone' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(review.bootId || '') ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(review.sessionId || '') || !Number.isSafeInteger(review.protectedUid) || review.protectedUid < 1 ||
      !Number.isSafeInteger(review.ordinaryUid) || review.ordinaryUid < 1 || review.ordinaryUid === review.protectedUid ||
      ![review.manifestSha256, review.nodeSha256, review.browserSha256, review.pythonSha256, review.runtimeSha256].every(hash) || !Number.isSafeInteger(review.issuedAt) || !Number.isSafeInteger(review.expiresAt) ||
      review.issuedAt > now || review.expiresAt <= now || review.expiresAt <= review.issuedAt || review.expiresAt - review.issuedAt > 8 * 60 * 60 * 1000 ||
      !exact(review.evidence, checks) || !checks.every(name => hash(review.evidence[name]))) throw Error('Deployment review is malformed, incomplete or expired.');
  for (const name of ['bootId', 'sessionId', 'protectedUid', 'ordinaryUid', 'manifestSha256', 'nodeSha256', 'browserSha256', 'pythonSha256', 'runtimeSha256']) if (review[name] !== expected[name]) throw Error(`Deployment review does not match current ${name}.`);
  return Object.freeze({ status: 'signed-review-matches', expiresAt: review.expiresAt, keySha256: fingerprint.toString('hex'),
    evidence: Object.freeze({ ...review.evidence }), limitation: 'Signed administrator assertions are not independent proof of the described checks; live deployment enforcement and separate target acceptance remain required.' });
}
