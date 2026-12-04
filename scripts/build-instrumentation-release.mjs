// Nodevision/scripts/build-instrumentation-release.mjs
// This command creates a new untrusted staging directory, not a system installation.

import { resolve } from 'node:path';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';

if (process.argv.length !== 3) throw Error('Usage: node scripts/build-instrumentation-release.mjs NEW_DIRECTORY');
const destination = resolve(process.argv[2]);
const manifest = await buildInstrumentationRelease(destination);
console.log(`Prepared ${manifest.files.length} files in ${destination}. The release is simulation-only and requires independent administrator review.`);
