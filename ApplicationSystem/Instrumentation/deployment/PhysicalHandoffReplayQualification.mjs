// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalHandoffReplayQualification.mjs
// Reject a repeated production handoff sequence over real protected/ordinary UIDs.
import { createConnection } from 'node:net';
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';
import { connectHandoff, handoffAddress, socketPeer } from '../handoff/HandoffSocket.mjs';
import { verifyHandoffReplay } from './HandoffReplayProtocol.mjs';

if (process.argv.length !== 2) throw Error('This guest qualification probe takes no arguments.');
const gate = await verifyPhysicalDeployment();
if (!gate.qualificationAudio) throw Error('The signed, guest-only clocked audio configuration is required.');
await gate.assertCurrent();
const socket = createConnection({ path: handoffAddress(gate.ordinaryUid) }); socket.pause(); socket.on('error', () => {});
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Handoff connection timed out.')), 5000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('error', error => { clearTimeout(timer); reject(error); });
    socket.once('close', () => { clearTimeout(timer); reject(Error('Handoff connection closed.')); });
  });
  const peer = await socketPeer(socket); await gate.assertCurrent();
  if (peer.uid !== gate.ordinaryUid) throw Error('The handoff listener has the wrong kernel UID.');
  await verifyHandoffReplay(socket);
} finally { socket.destroy(); }
let recovered;
for (let attempt = 0; attempt < 10 && !recovered; attempt++) {
  let connection, timer;
  try { connection = await connectHandoff({ gate, ordinaryUid: gate.ordinaryUid }); const reply = await Promise.race([connection.request('ping'), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Recovery ping timed out.')), 3000); })]); recovered = reply?.ready === true && Object.keys(reply).length === 1; }
  catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  finally { clearTimeout(timer); connection?.close(); }
}
if (!recovered) throw Error('Production handoff did not recover after replay rejection.');
process.stdout.write(`${JSON.stringify({ campaign: 'handoff-sequence-replay', passed: true, protectedUid: gate.protectedUid, ordinaryUid: gate.ordinaryUid,
  checks: ['kernel server UID verified', 'original request processed', 'replayed sequence rejected', 'production connection recovered'] })}\n`);
