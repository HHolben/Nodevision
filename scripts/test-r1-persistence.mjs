// Nodevision/scripts/test-r1-persistence.mjs
// Host-side R1 gate: simulated policy, real isolated persistence, and browser editor checks.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const linux = 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/';
const checks = [
  ['simulated metadata policies', 'python3', [`${linux}metadata_policy_test.py`]],
  ['real shared persistence and isolation', process.execPath, ['--test', `${linux}metadata.test.mjs`, `${linux}isolation.test.mjs`, `${linux}recovery.test.mjs`, 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/externalChanges.test.mjs', 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/service.test.mjs', 'ApplicationSystem/routes/api/fileSaveRoutes/recoveryRoute.test.mjs']],
  ['HTML full and isolated browser', process.execPath, ['scripts/test-html-editor-regression.mjs']],
  ['PNG and JPEG browser', process.execPath, ['scripts/test-raster-img1-browser.mjs']],
  ['HTML and MIDI conflict browser', process.execPath, ['scripts/test-external-conflict.mjs']],
  ['source and SVG browser', process.execPath, ['scripts/test-source-svg-conflict.mjs']],
  ['MIDI browser', process.execPath, ['scripts/test-midi-workspace.mjs']],
  ['Virtual World browser', process.execPath, ['scripts/test-world-conflict.mjs']],
  ['WAV browser (simulated persistence)', process.execPath, ['scripts/test-wav-w4a-browser.mjs']],
];
let failures = 0;
for (const [label, command, args] of checks) {
  console.log(`\nR1: ${label}`);
  const child = spawn(command, args, { cwd: root, stdio: 'inherit' });
  const result = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal })); });
  if (result.code !== 0) { console.error(`R1 failed: ${label} (${result.signal || result.code})`); failures++; }
}
if (failures) { console.error(`R1: ${failures} check(s) failed`); process.exitCode = 1; }
