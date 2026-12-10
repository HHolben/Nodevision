// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs
// Fixed, non-root physical microphone candidate. No command-line or environment override opens the gate.
import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';

const gate = await verifyPhysicalDeployment();
await gate.assertCurrent();
const launch = await launchProtectedBrowser({ browser: gate.browser, browserArguments: ['--ozone-platform=wayland'], prebuilt: true,
  allowMicrophone: true, privateBootstrap: true, profileRoot: gate.profileRoot, recordingDirectory: gate.recordingDirectory, childEnvironment: gate.environment });
let stopping = false, checking = false, failed = false;
async function stop(reason) {
  if (stopping) return; stopping = true;
  clearInterval(watcher); clearTimeout(expiry);
  if (reason) { failed = true; process.stderr.write(`${reason}\n`); }
  try { await launch.close(); } catch { failed = true; process.stderr.write('Protected browser cleanup is unconfirmed.\n'); }
}
const watcher = setInterval(() => {
  if (checking) { stop('Protected deployment monitoring stalled.').catch(() => {}); return; }
  checking = true;
  gate.assertCurrent().catch(() => stop('Protected deployment changed; recording was stopped.')).finally(() => { checking = false; });
}, 2000);
const expiry = setTimeout(() => { stop('Protected deployment review expired; recording was stopped.').catch(() => {}); }, Math.max(0, gate.expiresAt - Date.now()));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stop().catch(() => {}); });
try {
  await gate.assertCurrent();
  process.stdout.write('Protected microphone candidate: deployment checks passed; each device request still requires explicit review.\n');
  const result = await launch.done; if (result.code && result.code !== 0) failed = true;
} catch { failed = true; await stop('Protected deployment could not be maintained.'); }
finally { clearInterval(watcher); clearTimeout(expiry); if (!stopping) await stop(); }
if (failed) process.exitCode = 1;
