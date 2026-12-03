// Nodevision/ApplicationSystem/public/EditorSwitchGuardHtml.test.mjs
// This module tests dirty HTML session guarding even when the global toolbar flag is stale.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const stubs = {
  './EditorSwitchPrompt.mjs': 'export const createEditorSwitchPrompt = () => globalThis.htmlGuardTest.prompt;',
  '/ToolbarCallbacks/file/saveFile.mjs': 'export default async (...args) => globalThis.htmlGuardTest.save(...args);',
  '/panels/createToolbar.mjs': 'export const updateToolbarState = () => {};',
  './NodevisionSelection.mjs': 'export const installNodevisionSelectionCompatibility = () => {}; export const setNodevisionSelectedPath = () => {};'
};
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/EditorSwitchGuard.mjs') && stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return next(specifier, context);
} });
let callbacks, proceeded = 0, dirty = true, saving = false, errorMessage = '';
globalThis.htmlGuardTest = { save: async () => true, prompt: { describe() {}, hide() {}, setBusy() {}, showError(value) { errorMessage = value; }, show(value) { callbacks = value; } } };
globalThis.document = { querySelector: () => null, getElementById: () => null };
globalThis.window = { NodevisionState: { activeEditorFilePath: 'page.html', activePanelType: 'GraphicalEditor', fileIsDirty: false },
  __nvActiveHtmlEditorContext: { kind: 'html', filePath: 'page.html', ownsRevisionSave: true,
    get isDirty() { return dirty; }, get isSaving() { return saving; } }, dispatchEvent() {} };
globalThis.CustomEvent ||= class { constructor(type, options) { this.type = type; this.detail = options?.detail; } };
const { guardEditorSwitch, requestNodevisionFileSelection } = await import('./EditorSwitchGuard.mjs');
guardEditorSwitch('page.html', () => proceeded++);
assert.equal(proceeded, 0); assert.equal(typeof callbacks.onCancel, 'function');
callbacks.onCancel(); dirty = false;
guardEditorSwitch('page.html', () => proceeded++);
assert.equal(proceeded, 1);
dirty = true; saving = true;
guardEditorSwitch('page.html', () => proceeded++);
callbacks.onDiscard(); await new Promise(resolve => setTimeout(resolve, 0));
assert.match(errorMessage, /save is in progress/i); assert.equal(proceeded, 1);
callbacks.onCancel();
saving = false;
window.NodevisionState.fileIsDirty = true;
htmlGuardTest.save = async () => { throw Object.assign(Error('worker failed'), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' }); };
guardEditorSwitch('page.html', () => proceeded++);
callbacks.onSave(); await new Promise(resolve => setTimeout(resolve, 0));
assert.match(errorMessage, /save service is unavailable.*retry/i);
assert.equal(window.NodevisionState.fileIsDirty, true); assert.equal(proceeded, 1);
htmlGuardTest.save = async () => true;
callbacks.onSave(); await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(proceeded, 2); assert.equal(window.NodevisionState.fileIsDirty, false);
let switched;
window.__nvGetGraphicalEditorFileSwitchTarget = () => ({ filePath: 'page.html', isCurrent: () => true,
  async switchTo(path, options) { switched = { path, options }; } });
requestNodevisionFileSelection('next.html', { switchGraphicalEditor: true });
callbacks.onDiscard(); await new Promise(resolve => setTimeout(resolve, 0));
assert.deepEqual(switched, { path: 'next.html', options: { allowDirtyHtmlReplacement: true } });
