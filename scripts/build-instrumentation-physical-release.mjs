// Nodevision/scripts/build-instrumentation-physical-release.mjs
// Stage an unsigned physical-microphone candidate without installation or device access.
import { resolve } from 'node:path';
import { buildPhysicalInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs';

if (process.argv.length !== 3) throw Error('Usage: node scripts/build-instrumentation-physical-release.mjs NEW_DIRECTORY');
const destination = resolve(process.argv[2]), manifest = await buildPhysicalInstrumentationRelease(destination);
console.log(`Prepared ${manifest.files.length} unsigned physical-candidate files in ${destination}; administrator review and target acceptance are required.`);
