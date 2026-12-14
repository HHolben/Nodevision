// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalHandoffImpersonationProbe.mjs
// Verify the production protected client rejects a wrong-UID handoff server.
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';
import { connectHandoff } from '../handoff/HandoffSocket.mjs';

const gate = await verifyPhysicalDeployment();
if (!gate.qualificationAudio) throw Error('The hardware-free qualification guest is required.');
let rejected = false;
try {
  const connection = await connectHandoff({ gate, ordinaryUid: gate.ordinaryUid });
  connection.close();
} catch (error) {
  if (error.message !== 'The handoff server is not the configured ordinary identity.') throw error;
  rejected = true;
}
await gate.assertCurrent();
if (!rejected) throw Error('The impersonating handoff server was accepted.');
console.log(JSON.stringify({ campaign: 'handoff-impersonation', passed: true, protectedUid: process.getuid(), protectedPid: process.pid, ordinaryUid: gate.ordinaryUid,
  scope: 'production protected client rejects an actual wrong-UID server' }));
