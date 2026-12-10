// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalReviewRequest.mjs
// Prepare unsigned review inputs from the actual protected session; never activate a device.
import { inspectPhysicalDeploymentPrerequisites } from './PhysicalDeploymentGate.mjs';

const { expected } = await inspectPhysicalDeploymentPrerequisites();
const evidence = Object.fromEntries(['release', 'dependencies', 'identity', 'process-ipc', 'display', 'audio', 'portal', 'selinux', 'storage', 'device-policy', 'launcher', 'cleanup'].map(name => [name, null]));
process.stdout.write(`${JSON.stringify({ version: 1, purpose: 'physical-microphone', ...expected, issuedAt: null, expiresAt: null, evidence }, null, 2)}\n`);
