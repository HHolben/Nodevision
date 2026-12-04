// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlBasicFrameEditor.test.mjs
// This module tests basic editor assembly, guarded save and cleanup with injected frame and model doubles.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const stubs = {
  './HtmlEditingSurface.mjs': 'export const createHtmlEditingSurface = (...args) => globalThis.frameEditorTest.surface(...args);',
  './HtmlFrameDocument.mjs': 'export const createHtmlFrameDocument = (...args) => globalThis.frameEditorTest.model(...args);',
  './HtmlEditorSelection.mjs': 'export const createHtmlEditorSelection = () => ({ dispose() { globalThis.frameEditorTest.selectionDisposed++; } });',
  './HtmlFrameLayers.mjs': 'export const createHtmlFrameLayers = () => ({ dispose() { globalThis.frameEditorTest.layersDisposed = true; } });'
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith('/HtmlFrameActivation.mjs') && specifier === '/panels/createToolbar.mjs') return { url: 'data:text/javascript,export function updateToolbarState() {}', shortCircuit: true };
  if (context.parentURL?.endsWith('/HtmlBasicFrameEditor.mjs') && stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return nextResolve(specifier, context);
} });
class Element {
  constructor() { this.style = {}; this.listeners = new Map(); this.children = []; }
  setAttribute() {}
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
  removeEventListener(type, listener) { if (this.listeners.get(type) === listener) this.listeners.delete(type); }
  closest() { return null; }
}
const document = { createElement: () => new Element() };
const container = new Element(); container.ownerDocument = document;
globalThis.window = {};
const state = globalThis.frameEditorTest = { selectionDisposed: 0, surfaceDisposed: 0, modelDisposed: 0, saves: 0, frameListeners: new Map() };
state.surface = (_viewport, options) => { state.surfaceOptions = options; return { document: () => ({}), root: () => ({}), assertCurrent() {}, listen(_target, type, listener) { state.frameListeners.set(type, listener); }, dispose() { state.surfaceDisposed++; } }; };
state.model = (_surface, _path, options) => { state.modelOptions = options; return { open: async () => {}, html: () => '<html>source</html>', recoveryHtml: () => '<html>recovery</html>',
  replaceFrame: async () => { state.replacements = (state.replacements || 0) + 1; },
  history: { undo() { state.undos = (state.undos || 0) + 1; return true; }, redo() { return false; } },
  save: async () => { state.saves++; return { success: true }; }, get isDirty() { return false; }, dispose() { state.modelDisposed++; } }; };
const { mountBasicHtmlFrameEditor } = await import('./HtmlBasicFrameEditor.mjs');
const { activeHtmlPropertiesContext } = await import('/PanelInstances/Common/HtmlProperties/HtmlPropertiesContexts.mjs');
const editor = mountBasicHtmlFrameEditor('test.html', container);
await editor.ready;
const controls = container.children[0].children[0];
const button = text => controls.children.find(child => child.textContent === text);
const save = button('Save'), recovery = button('Show committed HTML for recovery'), replace = button('Replace unavailable frame');
const status = controls.children.find(child => child.textContent === 'Ready.');
assert.equal(controls.children.some(child => /^HTML editor:/.test(child.textContent || '')), false);
assert.equal(save.disabled, false);
assert.equal(container.__nvHtmlEditorContext.filePath, 'test.html');
assert.equal(container.__nvHtmlEditorContext.getHTML(), '<html>source</html>');
assert.equal(container.__nvHtmlEditorContext.ownsRevisionSave, true);
assert.ok(window.HTMLLayersContext);
assert.equal(activeHtmlPropertiesContext(), container.__nvHtmlEditorContext);
container.__nvHtmlEditorContext.deactivate(); assert.equal(window.HTMLLayersContext, null);
assert.equal(activeHtmlPropertiesContext(), null);
assert.equal(window.__nvActiveHtmlEditorContext, null);
container.__nvHtmlEditorContext.activate(); assert.ok(window.HTMLLayersContext);
assert.equal(activeHtmlPropertiesContext(), container.__nvHtmlEditorContext);
let shortcutSaves = 0, prevented = false;
window.saveCurrentFile = () => { shortcutSaves++; };
state.frameListeners.get('keydown')({ ctrlKey: true, key: 's', preventDefault() { prevented = true; } });
assert.equal(shortcutSaves, 1);
assert.equal(prevented, true);
state.frameListeners.get('keydown')({ ctrlKey: true, key: 'z', preventDefault() {}, stopPropagation() {} });
assert.equal(state.undos, 1);
await save.listeners.get('click')();
assert.equal(state.saves, 1);
state.surfaceOptions.onInvalidated(); state.modelOptions.onChange(true, null);
assert.match(status.textContent, /frame navigated/);
assert.equal(recovery.hidden, false);
assert.equal(state.layersDisposed, true); assert.equal(window.HTMLLayersContext, null);
assert.equal(activeHtmlPropertiesContext(), null);
recovery.listeners.get('click')();
assert.equal(controls.children.at(-1).value, '<html>recovery</html>');
assert.equal(replace.hidden, false);
await replace.listeners.get('click')();
assert.equal(state.replacements, 1); assert.equal(replace.hidden, true);
assert.ok(window.HTMLLayersContext); assert.equal(activeHtmlPropertiesContext(), container.__nvHtmlEditorContext);
editor.dispose(); editor.dispose();
assert.equal(state.surfaceDisposed, 1);
assert.equal(state.modelDisposed, 1);
assert.equal(state.selectionDisposed, 2);
assert.equal(container.__nvHtmlEditorContext, null);
assert.equal(window.__nvActiveHtmlEditorContext, null);
window.__nvPanelTabContentIsActive = () => false;
const inactive = mountBasicHtmlFrameEditor('background.html', container);
await inactive.ready;
assert.equal(window.__nvActiveHtmlEditorContext, null, 'a late background initialization cannot steal active ownership');
assert.equal(window.HTMLLayersContext, null);
inactive.dispose();
