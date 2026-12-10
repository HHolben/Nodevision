// Nodevision/scripts/test-r1-persistence.mjs
// Run named R1 test groups without hiding failed checks or substituting simulated persistence.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const linux = 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/';
const wav = 'ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/';
const midi = 'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/';
const checks = [
  { groups: ['preflight', 'component'], label: 'disposable mutation checks', command: process.execPath, args: ['scripts/test-r1-mutations.mjs'] },
  { groups: ['preflight', 'component'], label: 'simulated metadata policies', command: 'python3', args: [`${linux}metadata_policy_test.py`] },
  { groups: ['preflight', 'component'], label: 'migrated editor revision contract', command: process.execPath, args: ['--test', 'scripts/r1/editor-revision-contract.test.mjs'] },
  { groups: ['preflight', 'component'], label: 'MIDI and WAV components', command: process.execPath, args: ['--import', './scripts/register-browser-test-imports.mjs', '--test', `${midi}MidiEditorSave.test.mjs`, `${midi}MidiScorePointer.test.mjs`, `${wav}DecodeWav.test.mjs`, `${wav}EncodeWav.test.mjs`, `${wav}RecordingEdit.test.mjs`, `${wav}WavRecordingDocument.test.mjs`] },
  { groups: ['preflight', 'component'], label: 'shared Save shortcut and controls', command: process.execPath, args: ['--import', './scripts/register-browser-test-imports.mjs', '--test', 'ApplicationSystem/public/utils/documentRevision.test.mjs', 'ApplicationSystem/public/KeyboardShortcuts/SaveShortcut.test.mjs', 'ApplicationSystem/public/Controls/SaveMapping.test.mjs', 'ApplicationSystem/public/Controls/ControlsMetadata.test.mjs', 'ApplicationSystem/public/PanelInstances/Common/HtmlProperties/FrameProperties.test.mjs', 'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/FamilyTextEncoding.test.mjs', 'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlBasicFrameEditor.test.mjs', 'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/RegisterHTMLFallbackHotkeys.test.mjs', 'scripts/r1/inline-image-failure.test.mjs'] },
  { groups: ['worker', 'filesystem'], label: 'real shared persistence and isolation', command: process.execPath, args: ['--test', `${linux}metadata.test.mjs`, `${linux}wavPersistence.test.mjs`, `${linux}isolation.test.mjs`, `${linux}recovery.test.mjs`, 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/externalChanges.test.mjs', 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/service.test.mjs', 'ApplicationSystem/routes/api/fileSaveRoutes/recoveryRoute.test.mjs'] },
  { groups: ['worker', 'filesystem'], label: 'Session conditional persistence', command: process.execPath, args: ['ApplicationSystem/Sessions/SessionRegistry.test.mjs'] },
  ...[
    ['HTML full and isolated browser', 'scripts/test-html-editor-regression.mjs'],
    ['persisted Control Mappings browser', 'scripts/test-control-mapping-browser.mjs'],
    ['text and XML family production browser', 'scripts/test-family-production-browser.mjs'],
    ['Thing Description production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--thing-description'],
    ['JSON editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--json-editor'],
    ['MTL editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--mtl-editor'],
    ['Universal editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--universal-editor'],
    ['EPUB editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--epub-editor'],
    ['PHP editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--php-editor'],
    ['HTML linked-image crop production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--image-crop'],
    ['PDF annotation sidecar production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--pdf-editor'],
    ['Session editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--session-editor'],
    ['SCAD editor production browser', 'scripts/test-family-production-browser.mjs', process.execPath, '--scad-editor'],
    ['HTML Viewer one-click navigation', 'scripts/test-viewer-hyperlink-production-browser.mjs', process.execPath, '--require-no-executable-confirm'],
    ['PNG and JPEG browser', 'scripts/test-raster-img1-browser.mjs'],
    ['HTML and MIDI conflict browser', 'scripts/test-external-conflict.mjs'],
    ['source, SVG and CSV browser', 'scripts/test-source-svg-conflict.mjs'],
    ['graphical NBT browser', 'scripts/test-graphical-nbt-conflict.mjs'],
    ['MIDI browser', 'scripts/test-midi-workspace.mjs'],
    ['Virtual World browser', 'scripts/test-world-conflict.mjs'],
    ['WAV browser (simulated persistence)', 'scripts/test-wav-w4a-browser.mjs'],
    ['WAV authenticated production browser', 'scripts/test-wav-production-browser.mjs'],
    ['GOX browser (simulated persistence)', 'scripts/test-gox-browser.py', 'python3'],
    ['GOX authenticated production browser', 'scripts/test-gox-production-browser.mjs'],
    ['terrain map production persistence browser', 'scripts/test-terrain-map-editor-browser.mjs'],
  ].map(([label, file, command = process.execPath, ...extra]) => ({ groups: ['browser'], label, command, args: [file, ...extra] })),
];
const group = process.argv[2] || 'all';
if (!['all', 'preflight', 'component', 'worker', 'browser', 'filesystem'].includes(group) || process.argv.length > 3) {
  console.error('Usage: node scripts/test-r1-persistence.mjs [all|preflight|component|worker|browser|filesystem]');
  process.exit(2);
}
let failures = 0;
for (const check of checks.filter(item => group === 'all' || item.groups.includes(group))) {
  console.log(`\nR1: ${check.label}`);
  const started = Date.now();
  try {
    const grouped = process.platform !== 'win32';
    const child = spawn(check.command, check.args, { cwd: root, stdio: 'inherit', detached: grouped });
    let timedOut = false;
    const watchdog = setTimeout(() => {
      timedOut = true;
      console.error(`R1 timeout: ${check.label} exceeded 240 seconds`);
      try { if (grouped && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') console.error(error); }
    }, 240000);
    const result = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal })); }).finally(() => clearTimeout(watchdog));
    if (result.code !== 0 || timedOut) { console.error(`R1 failed: ${check.label} (${timedOut ? 'timeout' : result.signal || result.code})`); failures++; }
  } catch (error) { console.error(`R1 ${error.code === 'ENOENT' ? 'BLOCKED' : 'failed'}: ${check.label} (${error.code || error.message})`); failures++; }
  finally { console.log(`R1 duration: ${check.label}: ${((Date.now() - started) / 1000).toFixed(3)}s`); }
}
if (failures) { console.error(`R1: ${failures} check(s) failed`); process.exitCode = 1; }
