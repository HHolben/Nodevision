// Nodevision/scripts/start-protected-instrumentation.mjs
// This launcher owns a fresh browser profile and the experimental simulation-only protected instrumentation origin.

import { launchProtectedBrowser } from '../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs';

const args = process.argv.slice(2), options = {};
for (let i = 0; i < args.length; i += 2) {
  const key = { '--recording-directory': 'recordingDirectory', '--profile-root': 'profileRoot' }[args[i]];
  if (!key || !args[i + 1] || options[key]) throw Error('Usage: start-protected-instrumentation.mjs [--recording-directory PRIVATE_DIRECTORY] [--profile-root PRIVATE_DIRECTORY]');
  options[key] = args[i + 1];
}
const launch = await launchProtectedBrowser(options);
console.log('Protected instrumentation opened in a temporary Chromium profile.');
console.log('Simulation only. Microphone and other physical device access are disabled. Close the window or press Ctrl-C to exit.');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { launch.close().catch(error => { console.error(error); process.exitCode = 1; }); });
const result = await launch.done;
if (result.code && result.code !== 0) { console.error(`Chromium exited with status ${result.code}.`); process.exitCode = result.code; }
