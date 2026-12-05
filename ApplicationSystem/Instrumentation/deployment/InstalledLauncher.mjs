// Nodevision/ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs
// This release launcher is simulation-only and never enables physical capture.

import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';

const args = process.argv.slice(2), options = { prebuilt: true };
for (let i = 0; i < args.length; i += 2) {
  const key = { '--recording-directory': 'recordingDirectory', '--profile-root': 'profileRoot' }[args[i]];
  if (!key || !args[i + 1] || options[key]) throw Error('Usage: InstalledLauncher.mjs [--recording-directory PRIVATE_DIRECTORY] [--profile-root PRIVATE_DIRECTORY]');
  options[key] = args[i + 1];
}
const launch = await launchProtectedBrowser(options);
console.log('Installed instrumentation: simulation only; physical devices remain disabled.');
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { launch.close().catch(error => { console.error(error); process.exitCode = 1; }); });
const result = await launch.done;
if (result.code && result.code !== 0) process.exitCode = result.code;
