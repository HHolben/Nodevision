// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/HtmlFrameModeSwitch.test.mjs
// This module verifies explicit frame-mode selection and prevents switching away from unsaved legacy edits.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const stubs = {
  './RegisterHTMLFallbackHotkeys.mjs': 'export const normalizeEditorSavePath = value => value; export const sameEditorSavePath = (a,b) => a === b;',
  './MountHtmlEditorShell.mjs': 'export const mountHtmlEditorShell = scope => globalThis.modeTest.mount(scope);',
  './ConnectHtmlEditorInput.mjs': 'export function connectHtmlEditorInput() {}',
  './InitializeHtmlEditorTools.mjs': 'export async function initializeHtmlEditorTools(scope) { globalThis.modeTest.container.__nvHtmlEditorContext = { get isDirty() { return scope.htmlSession.wysiwyg.__nvHtmlDirty; }, get isSaving() { return globalThis.modeTest.saving; } }; }',
  './CreateSetEditorHtmlForPathHandler.mjs': 'export const createHtmlEditorCleanup = () => () => { globalThis.modeTest.legacyCleanups++; };',
  '../HtmlBasicFrameEditor.mjs': 'export const mountBasicHtmlFrameEditor = (...args) => globalThis.modeTest.basic(...args);'
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith('/HtmlEditorModeController.mjs') && specifier === './HtmlLiveContent.mjs') return { url: 'data:text/javascript,export function registerHtmlLiveContent() {}', shortCircuit: true };
  if (context.parentURL?.endsWith('/IsSvgEditorSavePath.mjs') && stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return nextResolve(specifier, context);
} });
class Element {
  constructor() { this.children = []; this.events = new Map(); this.style = {}; }
  setAttribute() {}
  append(...nodes) { this.children.push(...nodes); }
  prepend(node) { this.children.unshift(node); }
  addEventListener(name, listener) { this.events.set(name, listener); }
  removeEventListener(name, listener) { if (this.events.get(name) === listener) this.events.delete(name); }
}
const state = globalThis.modeTest = { legacyCleanups: 0, basicMounts: 0, basicCleanups: 0 };
state.mount = scope => { scope.htmlSession.wrapper = new Element(); scope.htmlSession.wysiwyg = { __nvHtmlDirty: true }; state.session = scope.htmlSession; };
state.basic = () => { state.basicMounts++; state.container.__nvHtmlEditorContext = { isDirty: false, isSaving: false }; return { ready: state.failOpen ? Promise.reject(Error('unavailable')) : Promise.resolve(), dispose() { state.basicCleanups++; } }; };
const container = state.container = { dataset: {}, ownerDocument: { createElement: () => new Element() }, querySelector: () => state.session?.wrapper, replaceChildren(node) { this.message = node; } };
const { renderEditor } = await import('./IsSvgEditorSavePath.mjs');
const dispose = await renderEditor('test.html', container);
assert.equal(container.dataset.nvHtmlEditingSurface, 'full');
assert.deepEqual(state.session.wrapper.children, [], 'Full mode does not add a status strip to the editor shell');
await assert.rejects(container.__nvHtmlEditorContext.switchEditingSurface('isolated-basic'), /save your changes/i);
assert.equal(state.basicMounts, 0);
state.session.wysiwyg.__nvHtmlDirty = false;
state.saving = true;
await assert.rejects(container.__nvHtmlEditorContext.switchEditingSurface('isolated-basic'), /current save/i);
state.saving = false;
await container.__nvHtmlEditorContext.switchEditingSurface('isolated-basic');
assert.equal(state.legacyCleanups, 1);
assert.equal(state.basicMounts, 1);
assert.equal(container.dataset.nvHtmlEditingSurface, 'isolated-basic');
await container.__nvHtmlEditorContext.switchEditingSurface('full');
assert.equal(state.basicCleanups, 1);
assert.equal(container.dataset.nvHtmlEditingSurface, 'full');
assert.deepEqual(state.session.wrapper.children, [], 'Switching back does not add a status strip');
dispose(); dispose();
assert.equal(state.legacyCleanups, 2);
const explicitDispose = await renderEditor('test.html', container, { editingSurface: 'isolated-basic' });
assert.equal(state.basicMounts, 2);
explicitDispose();
assert.equal(state.basicCleanups, 2);
state.failOpen = true;
const failedDispose = await renderEditor('test.html', container);
state.session.wysiwyg.__nvHtmlDirty = false;
await assert.rejects(container.__nvHtmlEditorContext.switchEditingSurface('isolated-basic'), /unavailable/);
assert.match(container.message.textContent, /reopen the document/i);
failedDispose();
