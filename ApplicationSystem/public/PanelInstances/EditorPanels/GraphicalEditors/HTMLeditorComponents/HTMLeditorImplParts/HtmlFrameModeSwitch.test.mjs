// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/HtmlFrameModeSwitch.test.mjs
// This module verifies explicit frame-mode selection and prevents switching away from unsaved legacy edits.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const stubs = {
  './RegisterHTMLFallbackHotkeys.mjs': 'export const normalizeEditorSavePath = value => value; export const sameEditorSavePath = (a,b) => a === b;',
  './MountHtmlEditorShell.mjs': 'export const mountHtmlEditorShell = scope => globalThis.modeTest.mount(scope);',
  './ConnectHtmlEditorInput.mjs': 'export function connectHtmlEditorInput() {}',
  './InitializeHtmlEditorTools.mjs': 'export async function initializeHtmlEditorTools() {}',
  './CreateSetEditorHtmlForPathHandler.mjs': 'export const createHtmlEditorCleanup = () => () => { globalThis.modeTest.legacyCleanups++; };',
  '../HtmlBasicFrameEditor.mjs': 'export const mountBasicHtmlFrameEditor = (...args) => globalThis.modeTest.basic(...args);'
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith('/IsSvgEditorSavePath.mjs') && stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return nextResolve(specifier, context);
} });
class Element {
  constructor() { this.children = []; this.events = new Map(); }
  append(...nodes) { this.children.push(...nodes); }
  prepend(node) { this.children.unshift(node); }
  addEventListener(name, listener) { this.events.set(name, listener); }
  removeEventListener(name, listener) { if (this.events.get(name) === listener) this.events.delete(name); }
}
const state = globalThis.modeTest = { legacyCleanups: 0, basicMounts: 0, basicCleanups: 0 };
state.mount = scope => { scope.htmlSession.wrapper = new Element(); scope.htmlSession.wysiwyg = { __nvHtmlDirty: true }; state.session = scope.htmlSession; };
state.basic = () => { state.basicMounts++; return { ready: Promise.resolve(), dispose() { state.basicCleanups++; } }; };
const container = { ownerDocument: { createElement: () => new Element() } };
const { renderEditor } = await import('./IsSvgEditorSavePath.mjs');
const dispose = await renderEditor('test.html', container);
const notice = state.session.wrapper.children[0], button = notice.children[0], message = notice.children[1];
button.events.get('click')();
assert.equal(state.basicMounts, 0);
assert.match(message.textContent, /save your changes/i);
state.session.wysiwyg.__nvHtmlDirty = false;
button.events.get('click')();
assert.equal(state.legacyCleanups, 1);
assert.equal(state.basicMounts, 1);
dispose(); dispose();
assert.equal(state.basicCleanups, 1);
const explicitDispose = await renderEditor('test.html', container, { editingSurface: 'isolated-basic' });
assert.equal(state.basicMounts, 2);
explicitDispose();
assert.equal(state.basicCleanups, 2);
