// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalSessionQualification.mjs
// Check the real signed review and active protected desktop in the marked guest.
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';

if (process.argv.length !== 2) throw Error('This guest qualification probe takes no arguments.');
const gate = await verifyPhysicalDeployment();
if (!gate.qualificationAudio) throw Error('The signed, guest-only clocked audio configuration is required.');
await gate.assertCurrent();
process.stdout.write(`${JSON.stringify({ campaign: 'protected-session-review', passed: true, protectedPid: process.pid,
  protectedUid: gate.protectedUid, ordinaryUid: gate.ordinaryUid, expiresAt: gate.expiresAt, qualificationAudio: true })}\n`);
process.stderr.write('The production-gate probe remains running for 90 seconds. Run the guest session-review stage now; press Enter to exit.\n');
await new Promise(resolve => {
  const finish = () => { clearTimeout(timer); process.stdin.removeListener('data', finish); process.removeListener('SIGTERM', finish); process.removeListener('SIGINT', finish); resolve(); };
  const timer = setTimeout(finish, 90000); process.stdin.once('data', finish); process.once('SIGTERM', finish); process.once('SIGINT', finish);
});
