// Nodevision/ApplicationSystem/public/panels/workspaceParts/ModeLayoutData.test.mjs
// These tests verify declarative mode layouts and reject executable or malformed user configuration.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readUserModeLayout, validateModeLayout } from './ModeLayoutData.mjs';
import { importModeLayout } from './ModeLayoutLoader.mjs';

const valid = { id: 'ExampleMode', type: 'row', children: [
  { type: 'cell', id: 'GraphicalEditor', role: 'activeEditor', panelClass: 'EditorPanel', flex: '1 1 80%' },
  { type: 'cell', id: 'VirtualMidiKeyboard', panelClass: 'ControlPanel', panelVars: { baseMidi: 60 } }
] };
const response = (text, options = {}) => new Response(text, options);

test('valid declarative settings are read as data and preserve layout options', async () => {
  let called; const result = await readUserModeLayout('/UserSettings/ModeLayouts/MidEditorMode.json', async (path, options) => { called = { path, options }; return response(JSON.stringify(valid)); });
  assert.deepEqual(result, valid); assert.equal(called.options.redirect, 'error'); assert.equal(called.options.cache, 'no-store');
  assert.equal(await readUserModeLayout('/UserSettings/ModeLayouts/Missing.json', async () => response('', { status: 404 })), null);
});

test('executable paths, malicious structures, duplicate editors and oversized settings are rejected', async () => {
  for (const path of ['/Notebook/payload.mjs', '/UserSettings/ModeLayouts/Mode.mjs', '/UserSettings/ModeLayouts/../evil.json', '//evil.test/a.json', '/UserSettings/ModeLayouts/a.json?x']) await assert.rejects(readUserModeLayout(path, () => { throw Error('unexpected fetch'); }), /path/);
  for (const value of [
    { ...valid, script: 'alert(1)' },
    { ...valid, children: [valid.children[0], valid.children[0]] },
    { ...valid, children: [{ type: 'cell', id: 'Info' }] },
    { ...valid, children: [{ ...valid.children[0], flex: '1;position:fixed' }] },
    { ...valid, children: [{ ...valid.children[0], panelVars: 'invalid' }] },
    JSON.parse('{"id":"x","type":"row","children":[{"type":"cell","role":"activeEditor","panelVars":{"__proto__":{"polluted":true}}}]}')
  ]) assert.throws(() => validateModeLayout(value));
  await assert.rejects(readUserModeLayout('/UserSettings/ModeLayouts/Mode.json', async () => response('x'.repeat(262145))), /too large/);
  await assert.rejects(readUserModeLayout('/UserSettings/ModeLayouts/Mode.json', async () => response('export default (() => alert(1))()')), /JSON/);
});

test('registered application defaults remain valid and executable user module paths are never imported', async () => {
  const paths = ['DefualtSVGEditorMode', 'MidEditorMode', 'ScadEditorMode', 'GifEditorMode', 'KMLviewerMode', 'KMLeditorMode', 'HandwritingOcrMode'];
  for (const name of paths) {
    const mod = await import(`../../Layouts/ModeLayouts/${name}.mjs`);
    assert.equal(validateModeLayout(mod.default), mod.default);
  }
  const oldFetch = globalThis.fetch, oldWarn = console.warn, requested = [];
  globalThis.fetch = async path => { requested.push(path); return response('window.__modeLayoutExecuted = true', { status: 200 }); };
  console.warn = () => {};
  try {
    const layout = await importModeLayout({ userModulePath: '/UserSettings/ModeLayouts/MidEditorMode.json', defaultModulePath: '/Layouts/ModeLayouts/MidEditorMode.mjs' });
    assert.equal(layout.id, 'MidEditorMode'); assert.deepEqual(requested, ['/UserSettings/ModeLayouts/MidEditorMode.json']);
    await assert.rejects(importModeLayout({ defaultModulePath: '/Notebook/evil.mjs' }), /Unregistered/);
    assert.equal(globalThis.__modeLayoutExecuted, undefined);
  } finally { globalThis.fetch = oldFetch; console.warn = oldWarn; }
});
