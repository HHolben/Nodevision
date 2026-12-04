// Nodevision/ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs
// This release launcher is simulation-only and never enables physical capture.

import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';

const launch = await launchProtectedBrowser({ prebuilt: true });
console.log('Installed instrumentation: simulation only; physical devices remain disabled.');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { launch.close().catch(error => { console.error(error); process.exitCode = 1; }); });
const result = await launch.done;
if (result.code && result.code !== 0) process.exitCode = result.code;
