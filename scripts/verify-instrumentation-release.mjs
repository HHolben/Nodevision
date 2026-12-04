// Nodevision/scripts/verify-instrumentation-release.mjs
// A matching manifest establishes consistency only; independent release authenticity is still required.

import { verifyInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs';
if (process.argv.length !== 3) throw Error('Usage: node scripts/verify-instrumentation-release.mjs RELEASE_DIRECTORY');
console.log(JSON.stringify(await verifyInstrumentationRelease(process.argv[2]), null, 2));
