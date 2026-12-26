// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs
// Verify release contents only; this is not an authenticity or physical-activation decision.

import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { nativePhysicalFiles } from './NativeReleaseFiles.mjs';
export { nativePhysicalFiles } from './NativeReleaseFiles.mjs';

const expected = new Set([
  'docs/inst-014-deployment-candidate.md',
  'docs/inst-014-browser-acceptance.md',
  'docs/inst-014-fedora-review-checklist.md',
  'docs/instrumentation-release-installation.md',
  'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs',
  'ApplicationSystem/Instrumentation/FakeUsbTmcBroker.mjs',
  'ApplicationSystem/Instrumentation/FakeTekReplies.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.mjs',
  'ApplicationSystem/Instrumentation/TekAfg3102WorkerProtocol.mjs',
  'ApplicationSystem/public/Instrumentation/TekAfg3102Waveform.mjs',
  'ApplicationSystem/public/Instrumentation/TekAfg3102Capabilities.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcFdWorker.py',
  'ApplicationSystem/Instrumentation/TrustedUsbTmcOpener.mjs',
  'ApplicationSystem/Instrumentation/TekUsbTmcSession.mjs',
  'ApplicationSystem/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs',
  'ApplicationSystem/Instrumentation/EngineeringWaveform.mjs',
  'ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs',
  'ApplicationSystem/Instrumentation/FramedInstrumentExchange.mjs',
  'ApplicationSystem/Instrumentation/InstrumentTransport.mjs',
  'ApplicationSystem/Instrumentation/TekDpo2000bReader.mjs',
  'ApplicationSystem/Instrumentation/TekDpo2000bWaveform.mjs',
  'ApplicationSystem/public/Instrumentation/TekDpo2000bReader.mjs',
  'ApplicationSystem/public/Instrumentation/TekWaveformInspection.mjs',
  'ApplicationSystem/public/Instrumentation/TekDpo2000bWaveform.mjs',
  'ApplicationSystem/public/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs',
  'ApplicationSystem/public/Instrumentation/EngineeringWaveform.mjs',
  'ApplicationSystem/public/Instrumentation/FakeTekReplies.mjs',
  'ApplicationSystem/Instrumentation/ProtectedBrowserWatchdog.mjs',
  'ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs',
  'ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs',
  'ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.desktop',
  'ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs',
  'ApplicationSystem/Instrumentation/deployment/CanaryProbe.mjs',
  'ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.mjs',
  'ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.mjs',
  'ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs',
  'ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs',
  'ApplicationSystem/Instrumentation/deployment/NativeReleaseFiles.mjs',
  'ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.mjs',
  'ApplicationSystem/Instrumentation/deployment/ReleaseOwnership.mjs',
  'ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.mjs',
  'ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.py',
  'ApplicationSystem/Instrumentation/deployment/ProbeStatus.py',
  'ApplicationSystem/Instrumentation/deployment/ProtectedIpcConnection.mjs',
  'ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-status.service',
  'ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.sysusers.conf',
  'ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.tmpfiles.conf',
  'ApplicationSystem/Instrumentation/storage/ProtectedRecordingApi.mjs',
  'ApplicationSystem/Instrumentation/storage/ProtectedRecordingLock.py',
  'ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.bundle.mjs',
  'ApplicationSystem/Instrumentation/client/index.html',
  'ApplicationSystem/Instrumentation/client/app.css',
  'ApplicationSystem/Instrumentation/client/app.bundle.js',
  'ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js'
]);
const physicalFiles = [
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


async function enumerate(root, path = '') {
  const directory = join(root, path), stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Release directories must not be symbolic links.');
  const paths = [];
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const name = path ? `${path}/${item.name}` : item.name, child = join(root, name), info = await lstat(child);
    if (info.isSymbolicLink()) throw Error('Release contains a symbolic link.');
    if (info.isDirectory()) paths.push(...await enumerate(root, name));
    else if (info.isFile() && info.nlink === 1) paths.push(name);
    else throw Error('Release contains an unsupported file.');
  }
  return paths;
}
async function readBoundedFile(path, limit) {
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) throw Error('Release file exceeds its limit or is not a regular file.');
    const buffer = Buffer.alloc(limit + 1); let length = 0;
    while (length < buffer.length) { const { bytesRead } = await file.read(buffer, length, buffer.length - length, length); if (!bytesRead) break; length += bytesRead; }
    if (length > limit) throw Error('Release file exceeds its limit.');
    return buffer.subarray(0, length);
  } finally { await file.close(); }
}
export async function verifyInstrumentationRelease(root, { purpose = 'simulation-only' } = {}) {
  if (!['simulation-only', 'physical-candidate', 'physical-native-candidate'].includes(purpose)) throw TypeError('Unsupported release purpose.');
  const layout = purpose === 'physical-native-candidate' ? new Set([...expected, ...physicalFiles, ...nativePhysicalFiles]) : purpose === 'physical-candidate' ? new Set([...expected, ...physicalFiles]) : expected;
  const paths = await enumerate(root);
  if (paths.length !== layout.size + 1 || !paths.includes('manifest.json') || paths.some(path => path !== 'manifest.json' && !layout.has(path))) throw Error('Release file set differs from the approved layout.');
  const raw = await readBoundedFile(join(root, 'manifest.json'), 1024 * 1024);
  const manifest = JSON.parse(raw);
  if (manifest.version !== 1 || manifest.purpose !== purpose || !Array.isArray(manifest.files) || manifest.files.length !== layout.size) throw Error('Invalid release manifest.');
  const seen = new Set();
  for (const entry of manifest.files) {
    if (!layout.has(entry.path) || seen.has(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > 32 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw Error('Invalid release manifest entry.');
    seen.add(entry.path); const stat = await lstat(join(root, entry.path));
    if (!stat.isFile() || stat.size !== entry.bytes) throw Error('Release file size differs from manifest.');
    const bytes = await readBoundedFile(join(root, entry.path), entry.bytes);
    if (bytes.length !== entry.bytes) throw Error('Release file size differs from manifest.');
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (hash !== entry.sha256) throw Error('Release file hash differs from manifest.');
  }
  return Object.freeze({ files: seen.size, integrity: 'matches-manifest', authenticity: 'unverified', physicalEligible: false });
}
