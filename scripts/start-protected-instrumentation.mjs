// Nodevision/scripts/start-protected-instrumentation.mjs
// This launcher owns a fresh browser profile and the experimental simulation-only protected instrumentation origin.

import { launchProtectedBrowser } from '../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs';

const launch = await launchProtectedBrowser();
console.log('Protected instrumentation opened in a temporary Chromium profile.');
console.log('Simulation only. Microphone and other physical device access are disabled. Close the window or press Ctrl-C to exit.');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { launch.close().catch(error => { console.error(error); process.exitCode = 1; }); });
const result = await launch.done;
if (result.code && result.code !== 0) { console.error(`Chromium exited with status ${result.code}.`); process.exitCode = result.code; }
