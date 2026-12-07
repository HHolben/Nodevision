// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs
// Verify release contents only; this is not an authenticity or physical-activation decision.

import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const expected = new Set([
  'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs',
  'ApplicationSystem/Instrumentation/FakeUsbTmcBroker.mjs',
  'ApplicationSystem/Instrumentation/FakeTekReplies.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.mjs',
  'ApplicationSystem/Instrumentation/LinuxUsbTmcFdWorker.py',
  'ApplicationSystem/Instrumentation/TrustedUsbTmcOpener.mjs',
  'ApplicationSystem/Instrumentation/TekUsbTmcSession.mjs',
  'ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs',
  'ApplicationSystem/Instrumentation/FramedInstrumentExchange.mjs',
  'ApplicationSystem/Instrumentation/InstrumentTransport.mjs',
  'ApplicationSystem/Instrumentation/TekDpo2000bReader.mjs',
  'ApplicationSystem/Instrumentation/TekDpo2000bWaveform.mjs',
  'ApplicationSystem/Instrumentation/ProtectedBrowserWatchdog.mjs',
  'ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs',
  'ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs',
  'ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs',
  'ApplicationSystem/Instrumentation/deployment/CanaryProbe.mjs',
  'ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.mjs',
  'ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.mjs',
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
export async function verifyInstrumentationRelease(root) {
  const paths = await enumerate(root);
  if (paths.length !== expected.size + 1 || !paths.includes('manifest.json') || paths.some(path => path !== 'manifest.json' && !expected.has(path))) throw Error('Release file set differs from the approved layout.');
  const raw = await readFile(join(root, 'manifest.json'));
  if (raw.length > 1024 * 1024) throw Error('Release manifest is too large.');
  const manifest = JSON.parse(raw);
  if (manifest.version !== 1 || manifest.purpose !== 'simulation-only' || !Array.isArray(manifest.files) || manifest.files.length !== expected.size) throw Error('Invalid release manifest.');
  const seen = new Set();
  for (const entry of manifest.files) {
    if (!expected.has(entry.path) || seen.has(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || entry.bytes > 32 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw Error('Invalid release manifest entry.');
    seen.add(entry.path); const stat = await lstat(join(root, entry.path));
    if (!stat.isFile() || stat.size !== entry.bytes) throw Error('Release file size differs from manifest.');
    const hash = createHash('sha256').update(await readFile(join(root, entry.path))).digest('hex');
    if (hash !== entry.sha256) throw Error('Release file hash differs from manifest.');
  }
  return Object.freeze({ files: seen.size, integrity: 'matches-manifest', authenticity: 'unverified', physicalEligible: false });
}
