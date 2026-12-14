// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs
// Build a separate, unsigned administrator-review candidate; never install or activate it.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';
import { nativePhysicalFiles, verifyInstrumentationRelease } from './ReleaseVerifier.mjs';

const root = new URL('../../../', import.meta.url);
const files = [
  'ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentReview.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalLogindProbe.py',
  'ApplicationSystem/Instrumentation/deployment/PhysicalLogindSession.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalSessionMonitor.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalSessionMonitor.py',
  'ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalUsbAudioPolicy.mjs',
  'ApplicationSystem/Instrumentation/deployment/PhysicalQualificationAudio.mjs',
  'ApplicationSystem/Instrumentation/native/UsbAudioBinding.mjs',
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
    await mkdir(dirname(join(destination, path)), { recursive: true, mode: 0o700 });
    await writeFile(join(destination, path), bytes, { flag: 'wx', mode: 0o600 });
    manifest.files.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  manifest.purpose = 'physical-candidate'; manifest.files.sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  await verifyInstrumentationRelease(destination, { purpose: 'physical-candidate' });
  return manifest;
}

// A distinct review-only layout adds the native host without changing the
// existing physical-candidate signing format or activating any subsystem.
export async function buildPhysicalNativeInstrumentationRelease(destination) {
  const manifest = await buildPhysicalInstrumentationRelease(destination);
  for (const path of nativePhysicalFiles) {
    const bytes = await readFile(new URL(path, root));
    await mkdir(dirname(join(destination, path)), { recursive: true, mode: 0o700 });
    await writeFile(join(destination, path), bytes, { flag: 'wx', mode: 0o600 });
    manifest.files.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  // Check the actual static import graph against the allowlisted release. This
  // prevents an added source dependency from silently producing a broken RPM.
  const graph = await build({ absWorkingDir: fileURLToPath(root), entryPoints: ['ApplicationSystem/Instrumentation/native/LinuxProtectedNativeConnection.mjs', 'ApplicationSystem/Instrumentation/native/LinuxProtectedNativeClient.mjs', 'ApplicationSystem/Instrumentation/native/LinuxProtectedNativeServer.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalHandoffImpersonationProbe.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalHandoffReplayQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalAudioFaultQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalSocketIntegrityQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/PhysicalSessionQualification.mjs', 'ApplicationSystem/Instrumentation/deployment/NativeDevelopmentPreflight.mjs', 'ApplicationSystem/Instrumentation/handoff/ProtectedHandoffCompanion.mjs'],
    bundle: true, write: false, outdir: '/tmp/nodevision-native-release-graph', platform: 'node', format: 'esm', target: 'node18', metafile: true, logLevel: 'silent' });
  const included = new Set(manifest.files.map(entry => entry.path));
  if (Object.keys(graph.metafile.inputs).some(path => !included.has(path)) || Object.values(graph.metafile.outputs).some(output => output.imports.some(item => item.external && !item.path.startsWith('node:')))) throw Error('Native release import graph is not covered by its approved file set.');
  manifest.purpose = 'physical-native-candidate'; manifest.files.sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
  await verifyInstrumentationRelease(destination, { purpose: 'physical-native-candidate' });
  return manifest;
}
