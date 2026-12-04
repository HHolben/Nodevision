// Nodevision/scripts/check-protected-instrumentation-deployment.mjs
// This read-only report cannot enable hardware and never performs system setup.

import { fileURLToPath } from 'node:url';
import { inspectProtectedDeployment } from '../ApplicationSystem/Instrumentation/ProtectedDeploymentDiagnostics.mjs';

const sourcePath = fileURLToPath(new URL('../ApplicationSystem/Instrumentation/', import.meta.url));
if (process.argv.length !== 2 && (process.argv.length !== 4 || process.argv[2] !== '--release')) throw Error('Usage: node scripts/check-protected-instrumentation-deployment.mjs [--release RELEASE_DIRECTORY]');
console.log(JSON.stringify(await inspectProtectedDeployment({ sourcePath, releasePath: process.argv[3] }), null, 2));
