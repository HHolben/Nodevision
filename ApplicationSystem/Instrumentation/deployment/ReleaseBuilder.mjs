// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs
// Build a reviewable simulation release in a new caller-owned directory, never a privileged installation.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../../../', import.meta.url);
const files = [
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
  'ApplicationSystem/Instrumentation/client/index.html',
  'ApplicationSystem/Instrumentation/client/app.css',
  'ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js'
];
const bundlePath = 'ApplicationSystem/Instrumentation/client/app.bundle.js';

export async function buildInstrumentationRelease(destination) {
  if (typeof destination !== 'string' || !destination) throw TypeError('New release directory required.');
  await mkdir(destination, { mode: 0o700 });
  const entries = [];
  async function save(path, bytes) {
    const target = join(destination, path); await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    entries.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  for (const path of files) await save(path, await readFile(new URL(path, root)));
  const result = await build({ entryPoints: [fileURLToPath(new URL('ApplicationSystem/Instrumentation/client/entry.mjs', root))], bundle: true, write: false,
    platform: 'browser', format: 'esm', target: 'chrome110', sourcemap: false, logLevel: 'silent', metafile: true });
  await save(bundlePath, result.outputFiles[0].contents);
  const store = await build({ entryPoints: [fileURLToPath(new URL('ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.mjs', root))], bundle: true, write: false,
    platform: 'node', format: 'esm', target: 'node18', sourcemap: false, logLevel: 'silent' });
  await save('ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.bundle.mjs', store.outputFiles[0].contents);
  const manifest = { version: 1, purpose: 'simulation-only', createdAt: new Date().toISOString(), files: entries.sort((a, b) => a.path.localeCompare(b.path)), browserInputs: Object.keys(result.metafile.inputs).sort() };
  await writeFile(join(destination, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return manifest;
}
