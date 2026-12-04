// Nodevision/scripts/probe-instrumentation-canary.mjs
// Run under the ordinary identity while the separately launched disposable canary is alive.

import { probeInstrumentationCanary } from '../ApplicationSystem/Instrumentation/deployment/CanaryProbe.mjs';
if (process.argv.length !== 4) throw Error('Usage: node scripts/probe-instrumentation-canary.mjs CANARY_DIRECTORY CANARY_PID');
const result = await probeInstrumentationCanary(process.argv[2], Number(process.argv[3]));
console.log(JSON.stringify(result, null, 2));
if (Object.values(result).some(value => value !== false)) process.exitCode = 1;
