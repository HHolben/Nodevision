// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs
// Fixed, non-root physical microphone candidate. No command-line or environment override opens the gate.
import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';

const gate = await verifyPhysicalDeployment();
await gate.assertCurrent();
const launch = await launchProtectedBrowser({ browser: gate.browser, browserArguments: ['--ozone-platform=wayland'], prebuilt: true,
  allowMicrophone: gate.releasePurpose !== 'physical-native-candidate', privateBootstrap: true, profileRoot: gate.profileRoot, recordingDirectory: gate.recordingDirectory, childEnvironment: gate.environment });
let companion, nativeServer;
try {
  if (gate.releasePurpose === 'physical-native-candidate') {
    nativeServer = await (await import('../native/LinuxProtectedNativeServer.mjs')).startLinuxProtectedNativeServer({ gate });
    companion = await (await import('../handoff/ProtectedHandoffCompanion.mjs')).startProtectedHandoffCompanion({ gate });
  }
} catch (error) { await nativeServer?.close(); await launch.close(); throw error; }
let stopping = false, checking = false, failed = false;
async function stop(reason) {
  if (stopping) return; stopping = true;
  clearInterval(watcher); clearTimeout(expiry);
  if (reason) { failed = true; process.stderr.write(`${reason}\n`); }
  const results = await Promise.allSettled([Promise.resolve().then(async () => { await companion?.close(); await nativeServer?.close(); }), Promise.resolve().then(() => launch.close())]);
  if (results.some(result => result.status === 'rejected')) { failed = true; process.stderr.write('Protected browser or handoff cleanup is unconfirmed.\n'); }
}
const watcher = setInterval(() => {
  if (checking) { stop('Protected deployment monitoring stalled.').catch(() => {}); return; }
  checking = true;
  gate.assertCurrent({ allowInactive: gate.releasePurpose === 'physical-native-candidate' }).catch(() => stop('Protected deployment changed; recording was stopped.')).finally(() => { checking = false; });
}, 2000);
const expiry = setTimeout(() => { stop('Protected deployment review expired; recording was stopped.').catch(() => {}); }, Math.max(0, gate.expiresAt - Date.now()));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stop().catch(() => {}); });
try {
  await gate.assertCurrent();
  process.stdout.write(gate.releasePurpose === 'physical-native-candidate'
    ? gate.qualificationAudio ? 'Protected instrumentation candidate: hardware-free qualification audio is enabled; each device request requires review.\n' : gate.usbAudioPolicy ? 'Protected instrumentation candidate: restricted USB microphone configuration is enabled; each device request requires review.\n' : 'Protected instrumentation candidate: deployment checks passed; no restricted USB microphone is configured.\n'
    : 'Protected microphone candidate: deployment checks passed; each device request still requires explicit review.\n');
  const result = await launch.done; if (result.code && result.code !== 0) failed = true;
} catch { failed = true; await stop('Protected deployment could not be maintained.'); }
finally { clearInterval(watcher); clearTimeout(expiry); if (!stopping) await stop(); }
if (failed) process.exitCode = 1;
