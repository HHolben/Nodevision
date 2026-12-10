// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs
// Build a separate, unsigned administrator-review candidate; never install or activate it.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';

const root = new URL('../../../', import.meta.url);
const files = [
  'ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentReview.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalLogindProbe.py',
  'ApplicationSystem/Instrumentation/deployment/PhysicalLogindSession.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalReviewRequest.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs',
  'ApplicationSystem/Instrumentation/deployment/microphone-policy.template.json',
  'ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-physical.service',
  'docs/inst-015-physical-deployment.md'
];

export async function buildPhysicalInstrumentationRelease(destination) {
  const manifest = await buildInstrumentationRelease(destination);
  for (const path of files) {
    const bytes = await readFile(new URL(path, root));
    await writeFile(join(destination, path), bytes, { flag: 'wx', mode: 0o600 });
    manifest.files.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  manifest.purpose = 'physical-candidate'; manifest.files.sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  await verifyInstrumentationRelease(destination, { purpose: 'physical-candidate' });
  return manifest;
}
