// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs
// This program probes installed production sockets without discovering hardware.
import { verifyPhysicalDeployment } from './PhysicalDeploymentGate.mjs';
import { startLinuxProtectedNativeServer } from '../native/LinuxProtectedNativeServer.mjs';
import { createLinuxProtectedNativeClient } from '../native/LinuxProtectedNativeClient.mjs';
import { connectHandoff } from '../handoff/HandoffSocket.mjs';

// No test gate, identity, socket or review is accepted from arguments or env.
const gate = await verifyPhysicalDeployment();
let server, client, connection, signalProbe;
try {
  server = await startLinuxProtectedNativeServer({ gate });
  client = createLinuxProtectedNativeClient({ gate });
  const native = await client.connect();
  const inventory = await native.inventory();
  if (!Array.isArray(inventory)) throw Error('Unexpected protected inventory.');
  native.close(); client.close();
  connection = await connectHandoff({ gate, ordinaryUid: gate.ordinaryUid });
  const reply = await connection.request('ping');
  if (!reply || reply.ready !== true || Object.keys(reply).length !== 1) throw Error('The workspace handoff did not respond correctly.');
  let checking = false;
  signalProbe = () => {
    if (checking) return; checking = true;
    void (async () => {
      await gate.assertCurrent({ allowInactive: true });
      const after = await connection.request('ping');
      if (!after || after.ready !== true || Object.keys(after).length !== 1) throw Error('The handoff did not recover after denial probes.');
      process.stdout.write(`${JSON.stringify({ campaign: 'identity-denial-cleanup', passed: true, protectedPid: process.pid })}\n`);
    })().catch(() => process.stdout.write(`${JSON.stringify({ campaign: 'identity-denial-cleanup', passed: false, protectedPid: process.pid })}\n`));
  };
  process.on('SIGUSR1', signalProbe);
  process.stdout.write(`${JSON.stringify({ nativeClientAndHostConnected: true, protectedToWorkspaceConnected: true, protectedPid: process.pid, protectedUid: process.getuid(), ordinaryUid: gate.ordinaryUid, note: 'Kernel socket peers and the installed production gate were used. No device discovery, acquisition, release, desktop approval or third-UID test was performed.' })}\n`);
  process.stderr.write('Sockets remain open for up to 90 seconds for ordinary and third-identity denial probes. Press Enter to stop.\n');
  await new Promise(resolve => {
    const finish = () => { clearTimeout(timer); process.stdin.removeListener('data', finish); process.removeListener('SIGTERM', finish); process.removeListener('SIGINT', finish); resolve(); };
    const timer = setTimeout(finish, 90000); process.stdin.once('data', finish); process.once('SIGTERM', finish); process.once('SIGINT', finish);
  });
} finally { if (signalProbe) process.removeListener('SIGUSR1', signalProbe); connection?.close(); client?.close(); await server?.close(); }
