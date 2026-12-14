// Nodevision/scripts/build-instrumentation-native-development.mjs
// Stage a complete unsigned native candidate for local administrator review.
import { resolve } from 'node:path';
import { buildPhysicalNativeInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/PhysicalReleaseBuilder.mjs';

if (process.argv.length !== 3) throw Error('Usage: node scripts/build-instrumentation-native-development.mjs NEW_DIRECTORY');
const destination = resolve(process.argv[2]), manifest = await buildPhysicalNativeInstrumentationRelease(destination);
console.log(`Prepared ${manifest.files.length} unsigned native candidate files in ${destination}. The manifest is a consistency check, not a trust anchor; installation and independent session review remain required.`);
