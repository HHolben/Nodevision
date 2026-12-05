// Exercise R1 assertions against disposable defective copies; never mutate the checkout.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(path.join(tmpdir(), 'nodevision-r1-mutations-'));
const publicRoot = 'ApplicationSystem/public';
const midi = 'PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents';
const hook = path.join(root, 'scripts/register-browser-test-imports.mjs');
function check(label, directory, file, mutation) {
  const fixture = path.join(temp, label.replaceAll(' ', '-'));
  for (const part of ['Commands', 'Controls', 'KeyboardShortcuts', 'utils', midi]) {
    const destination = path.join(fixture, part);
    cpSync(path.join(root, publicRoot, part), destination, { recursive:true });
  }
  const midiSave = path.join(fixture, midi, 'MidiEditorSave.mjs');
  const sourceUrl = pathToFileURL(path.join(root, publicRoot) + '/').href;
  writeFileSync(midiSave, readFileSync(midiSave, 'utf8').replaceAll("from '/", `from '${sourceUrl}`));
  if (mutation) {
    const target = path.join(fixture, directory, mutation.file), contents = readFileSync(target, 'utf8');
    if (!contents.includes(mutation.before)) throw Error(`${label}: mutation target missing`);
    writeFileSync(target, contents.replace(mutation.before, mutation.after));
  }
  const run = spawnSync(process.execPath, ['--import', hook, '--test', path.join(fixture, directory, file)], { cwd:root, encoding:'utf8', timeout:30000 });
  if (run.error) throw run.error;
  if ((!mutation && run.status !== 0) || (mutation && (run.status === 0 || !run.stdout.includes('ERR_ASSERTION')))) {
    throw Error(`${label}: expected ${mutation ? 'assertion failure' : 'pass'}, exit ${run.status}\n${run.stdout}\n${run.stderr}`);
  }
  console.log(`${mutation ? 'DETECTED' : 'PASS'} ${label}`);
}
try {
  check('shortcut baseline', 'KeyboardShortcuts', 'SaveShortcut.test.mjs');
  check('duplicate pending Save', 'KeyboardShortcuts', 'SaveShortcut.test.mjs', { file:'SaveShortcut.mjs', before:'if (pending.has(active) || active.isSaving) return true;', after:'if (active.isSaving) return true;' });
  check('inactive editor Save', 'KeyboardShortcuts', 'SaveShortcut.test.mjs', { file:'SaveShortcut.mjs', before:'if (activate?.() === false) return true;', after:'' });
  check('mapping baseline', 'Controls', 'SaveMapping.test.mjs');
  check('lost persisted mapping', 'Controls', 'SaveMapping.test.mjs', { file:'SaveMapping.mjs', before:'storage.setItem(SAVE_MAPPING_KEY, JSON.stringify(settings));', after:'' });
  check('MIDI baseline', midi, 'MidiEditorSave.test.mjs');
  check('MIDI marks newest revision clean', midi, 'MidiEditorSave.test.mjs', { file:'MidiEditorSave.mjs', before:'savingHistory?.markSaved(savingRevision)', after:'savingHistory?.markSaved(savingHistory.revision)' });
  check('MIDI marks clean before failed write', midi, 'MidiEditorSave.test.mjs', { file:'MidiEditorSave.mjs', before:'const saveResult = await saveDocumentRevision({', after:'savingHistory?.markSaved(savingRevision);\n    const saveResult = await saveDocumentRevision({' });
} finally { rmSync(temp, { recursive:true, force:true }); }
