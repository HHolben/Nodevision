// Nodevision/ApplicationSystem/public/PanelInstances/Common/HtmlProperties/FrameProperties.test.mjs
// This module tests the existing Properties controller against an isolated canonical editor context.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const stubs = {
  '../../../Education/HtmlAssociations.mjs': 'export const mountHtmlAssociations = () => ({ refresh() {}, dispose() {} });',
  './PropertiesSurface.mjs': 'export const createPropertiesSurface = () => globalThis.framePropertiesFixture.ui;',
  './HtmlPropertiesContexts.mjs': 'export const activeHtmlPropertiesContext = () => globalThis.framePropertiesFixture.context; export const htmlPropertiesContexts = () => []; export const subscribeHtmlPropertiesContext = handler => { globalThis.framePropertiesFixture.ownerListener = handler; return () => {}; };',
  './HtmlCssDocument.mjs': 'export const prepareHtmlCssDocument = () => { throw Error("legacy CSS path used"); }; export const discoverHtmlProperties = () => { throw Error("legacy CSS path used"); };',
  './PropertiesEdit.mjs': 'export const beginPropertiesEdit = () => { throw Error("legacy preview path used"); };'
};
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/PropertiesController.mjs') && stubs[specifier]) {
    return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  }
  return next(specifier, context);
} });
class Control {
  constructor() { this.value = ''; this.children = []; this.listeners = new Map(); this.textContent = ''; }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  removeEventListener(type) { this.listeners.delete(type); }
  replaceChildren(...children) { this.children = children; }
}
const ui = Object.fromEntries(['identity', 'effective', 'authored', 'sources', 'status', 'property', 'destination', 'value'].map(name => [name, new Control()]));
ui.sources.ownerDocument = { createElement: () => new Control() };
ui.buttons = Object.fromEntries(['preview', 'apply', 'cancel', 'undo', 'redo', 'save', 'refresh'].map(name => [name, new Control()]));
ui.picker = { element: new Control(), setValue() {} };
ui.setMode = value => { ui.isolated = value; };
ui.destinations = (_targets, isolated) => { ui.isolatedDestination = isolated; ui.destination.value = ''; ui.sources.replaceChildren(); };
let selected = { localName: 'p', style: { getPropertyValue: () => 'normal' } }, title = '<img src=x onerror=alert(1)>', aria = 'initial label', editable = true, changes = 0, selectionHandler, styleChange;
const selection = { getElement: () => selected, subscribe(handler) { selectionHandler = handler; return () => {}; }, bookmark: () => null };
const history = { canUndo: () => true, canRedo: () => false, undo() { this.undone = true; } };
const context = { filePath: 'page.html', editorElement: {}, isolatedProperties: true, selection, history,
  inspect: () => ({ localName: editable ? 'p' : 'object', attributes: [{ name: 'title', value: title }, { name: 'onclick', value: '<script>x()</script>' }, { name: 'aria-label', value: aria }], editable }),
  setAttribute(_element, name, value) { if (name === 'title') title = value; else if (name === 'aria-label') aria = value; else throw Error('unexpected attribute'); changes++; },
  setStyle(element, name, value) { styleChange = { element, name, value }; changes++; },
  save: async () => ({ success: true }) };
globalThis.framePropertiesFixture = { ui, context };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const host = new Control();
const { mountHtmlProperties } = await import('./PropertiesController.mjs');
const controller = mountHtmlProperties(host);
await Promise.resolve();
assert.equal(ui.isolated, true); assert.equal(ui.isolatedDestination, true);
assert.equal(ui.value.value, title);
assert.equal(ui.sources.children[0].textContent, `title = ${title}`);
assert.equal(ui.sources.children[1].textContent, 'onclick = <script>x()</script>');
assert.equal(ui.buttons.preview.disabled, true);
ui.value.value = 'new title'; await controller.invoke('apply');
assert.equal(title, 'new title'); assert.equal(changes, 1);
ui.property.value = 'aria-label'; await controller.refresh(); assert.equal(ui.value.value, 'initial label');
ui.value.value = 'updated label'; await controller.invoke('apply'); assert.equal(aria, 'updated label'); assert.equal(changes, 2);
ui.property.value = 'font-weight'; await controller.refresh(); assert.equal(ui.value.value, 'normal');
ui.value.value = ' BOLD '; await controller.invoke('apply');
assert.deepEqual(styleChange, { element: selected, name: 'font-weight', value: 'bold' }); assert.equal(changes, 3);
await controller.invoke('undo'); assert.equal(history.undone, true);
context.inspectProperty = (_element, name) => name === 'title' ? {editable:false,reason:'Dynamic value is protected.'} : null;
ui.property.value='title'; await controller.refresh();
assert.equal(ui.buttons.apply.disabled,true); assert.match(ui.status.textContent,/Dynamic value is protected/);
await controller.invoke('apply'); assert.equal(changes,3); delete context.inspectProperty;
selected = { localName: 'span' }; editable = false; selectionHandler(); await Promise.resolve();
assert.equal(ui.buttons.apply.disabled, true);
await controller.invoke('apply'); assert.equal(changes, 3);
assert.match(ui.status.textContent, /unavailable/);
let finishSave;
context.save = () => new Promise(resolve => { finishSave = resolve; });
const pendingSave = controller.invoke('save');
globalThis.framePropertiesFixture.ownerListener(null);
finishSave({ success: true }); await pendingSave;
assert.equal(ui.status.textContent, 'Select an HTML element.', 'a late save cannot publish status into a replacement context');
controller.dispose();
