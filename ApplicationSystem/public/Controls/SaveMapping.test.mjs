// Nodevision/ApplicationSystem/public/Controls/SaveMapping.test.mjs
// Verify persisted Save mappings, conflict validation, restoration, and failed writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getNodevisionCommandDefinition, registerNodevisionCommand } from '../Commands/NodevisionCommandRegistry.mjs';
import { DEFAULT_SAVE_MAPPING, SAVE_MAPPING_KEY, loadSaveMapping, saveSaveMapping, validateSaveMapping } from './SaveMapping.mjs';
import { matchesSaveShortcut } from '../KeyboardShortcuts/SaveShortcut.mjs';

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
const rows = [
  { id: 'editor.save', label: 'Save', shortcuts: ['Ctrl/Cmd+S'] },
  { id: 'other.undo', label: 'Undo', shortcuts: ['Ctrl/Cmd+Z'] },
];
test('Save mapping persists, restores, and leaves unrelated settings intact', () => {
  const original = getNodevisionCommandDefinition('editor.save');
  const data = storage({ [SAVE_MAPPING_KEY]: JSON.stringify({ 'other.command': 'G' }), unrelated: 'keep' });
  try {
    assert.equal(saveSaveMapping('ctrl/cmd+shift+f', rows, data), 'Ctrl/Cmd+Shift+F');
    assert.equal(matchesSaveShortcut({key:'f',ctrlKey:true,shiftKey:true}), true);
    assert.equal(matchesSaveShortcut({key:'s',ctrlKey:true}), false);
    assert.equal(JSON.parse(data.getItem(SAVE_MAPPING_KEY))['other.command'], 'G');
    assert.equal(data.getItem('unrelated'), 'keep');
    registerNodevisionCommand(original); loadSaveMapping(data);
    assert.equal(getNodevisionCommandDefinition('editor.save').defaultShortcut, 'Ctrl/Cmd+Shift+F');
    assert.equal(saveSaveMapping(DEFAULT_SAVE_MAPPING, rows, data), DEFAULT_SAVE_MAPPING);
    registerNodevisionCommand({ ...original, defaultShortcut:'Alt+K' }); loadSaveMapping(data);
    assert.equal(getNodevisionCommandDefinition('editor.save').defaultShortcut, DEFAULT_SAVE_MAPPING);
  } finally { registerNodevisionCommand(original); }
});

test('invalid, conflicting, and failed writes leave the live mapping unchanged', () => {
  const original = getNodevisionCommandDefinition('editor.save');
  const data = storage();
  try {
    for (const shortcut of ['', 'S', 'Ctrl+Ctrl+K', 'Ctrl+Alt', 'Shift+F']) assert.throws(() => validateSaveMapping(shortcut, rows));
    assert.throws(() => validateSaveMapping('Ctrl+Z', rows), /reserved/);
    for (const shortcut of ['Ctrl+Shift+C', 'Ctrl+Shift+I', 'Ctrl+Shift+J']) assert.throws(() => validateSaveMapping(shortcut, rows), /reserved/);
    assert.throws(() => validateSaveMapping('Cmd+Z', rows), /reserved/);
    assert.throws(() => validateSaveMapping('Ctrl/Cmd+Shift+F', [...rows, { id:'other', label:'Other action', shortcuts:['Ctrl+Shift+F'] }]), /Other action/);
    assert.throws(() => saveSaveMapping('Ctrl+K', rows, { ...data, setItem() { throw Error('storage denied'); } }), /storage denied/);
    assert.equal(getNodevisionCommandDefinition('editor.save').defaultShortcut, original.defaultShortcut);
    assert.throws(() => saveSaveMapping('Ctrl+K', rows, storage({ [SAVE_MAPPING_KEY]:'not-json' })), /existing settings were not changed/);
  } finally { registerNodevisionCommand(original); }
});
