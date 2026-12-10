// Nodevision/ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.mjs
// Check an externally anchored Ed25519 signature and release consistency without authorizing hardware.
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';

async function readBounded(path, limit) {
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw Error('Verification input is not a bounded regular file.');
    const buffer = Buffer.alloc(limit + 1); let length = 0;
    while (length < buffer.length) { const { bytesRead } = await file.read(buffer, length, buffer.length - length, length); if (!bytesRead) break; length += bytesRead; }
    if (length > limit) throw Error('Verification input exceeds its limit.');
    return buffer.subarray(0, length);
  } finally { await file.close(); }
}

export async function verifySignedInstrumentationRelease({ release, publicKey, signature, expectedKeySha256, purpose = 'simulation-only' } = {}) {
  if (typeof release !== 'string' || !isAbsolute(release) || !(publicKey instanceof Uint8Array) || publicKey.length > 4096 || !(signature instanceof Uint8Array) || signature.length !== 64 || !/^[a-f0-9]{64}$/.test(expectedKeySha256 || '')) throw TypeError('An absolute release, bounded Ed25519 public key and signature, and pinned fingerprint are required.');
  const pem = Buffer.from(publicKey).toString('utf8');
  if (!/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(pem)) throw Error('A PEM public key is required.');
  let key; try { key = createPublicKey(pem); } catch { throw Error('Invalid public key.'); }
  if (key.asymmetricKeyType !== 'ed25519') throw Error('An Ed25519 public key is required.');
  const fingerprint = createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest();
  if (!timingSafeEqual(fingerprint, Buffer.from(expectedKeySha256, 'hex'))) throw Error('Public key fingerprint does not match the independent pin.');
  const manifestPath = join(release, 'manifest.json'), manifest = await readBounded(manifestPath, 1024 * 1024);
  if (!verify(null, manifest, key, signature)) throw Error('Release manifest signature is invalid.');
  const consistency = await verifyInstrumentationRelease(release, { purpose }), after = await readBounded(manifestPath, 1024 * 1024);
  if (!manifest.equals(after)) throw Error('Release manifest changed during verification.');
  return Object.freeze({ signature: 'valid-at-check', keySha256: fingerprint.toString('hex'), manifestSha256: createHash('sha256').update(manifest).digest('hex'),
    consistency, physicalEligible: false, limitation: 'The key pin must be independently trusted. Files can change after or during path-based checks; ACLs, mounts, dependencies, desktop/audio isolation and device policy are not verified.' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [release, keyPath, signaturePath, expectedKeySha256, ...extra] = process.argv.slice(2);
    if (extra.length || !release || !keyPath || !signaturePath || !expectedKeySha256) throw Error('Usage: SignedReleaseVerifier.mjs ABSOLUTE_RELEASE PUBLIC_KEY_PEM SIGNATURE_BIN PINNED_KEY_SHA256');
    const [publicKey, signature] = await Promise.all([readBounded(keyPath, 4096), readBounded(signaturePath, 64)]);
    process.stdout.write(`${JSON.stringify(await verifySignedInstrumentationRelease({ release, publicKey, signature, expectedKeySha256 }), null, 2)}\n`);
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
