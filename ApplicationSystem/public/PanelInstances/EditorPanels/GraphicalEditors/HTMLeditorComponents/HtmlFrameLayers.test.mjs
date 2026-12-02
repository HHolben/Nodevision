// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameLayers.test.mjs
// This module tests lifecycle ownership of the read-only shared HTML Layers provider with injected controls.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/HtmlFrameLayers.mjs') && specifier === '/PanelInstances/Common/Layers/htmlLayersContext.mjs') {
    return { url: 'data:text/javascript,' + encodeURIComponent('export const createHtmlLayersContext = (...args) => globalThis.frameLayersTest.create(...args);'), shortCircuit: true };
  }
  return next(specifier, context);
} });
let options, detached = 0, selected, current = true;
globalThis.frameLayersTest = { create(_root, settings) { options = settings; return { title: settings.title, attachHost() { return () => { detached++; }; } }; } };
const { createHtmlFrameLayers } = await import('./HtmlFrameLayers.mjs');
const root = {}, selection = { selectElement(value) { selected = value; } };
const provider = createHtmlFrameLayers(root, selection, () => { if (!current) throw Error('stale'); });
assert.equal(options.readOnly, true);
assert.ok(root.__nvFrameReadOnlyLayers);
options.onReveal(root); assert.equal(selected, root);
const host = { textContent: '' }, detach = provider.attachHost(host);
detach(); detach(); assert.equal(detached, 1);
provider.attachHost(host); current = false; options.onReveal({}); assert.equal(selected, root);
provider.dispose(); provider.dispose(); assert.equal(detached, 2); assert.match(host.textContent, /unavailable/);
assert.equal(root.__nvFrameReadOnlyLayers, undefined);
assert.equal(provider.attachHost(host), null);

class Control {
  constructor() { this.children = []; this.listeners = new Map(); }
  append(value) { this.children.push(value); }
  addEventListener(name, handler) { this.listeners.set(name, handler); }
  remove() { this.removed = true; }
}
const parent = {}, previous = { parentNode: parent }, trailingText = { parentNode: parent },
  next = { parentNode: parent, nextSibling: trailingText }, element = { parentNode: parent, previousElementSibling: previous, nextElementSibling: next };
const calls = [], errors = [];
const editable = createHtmlFrameLayers({}, { getElement: () => element }, () => {}, {
  reorder: (...args) => calls.push(args), onError: error => errors.push(error.message)
});
const panel = new Control(); panel.ownerDocument = { createElement: () => new Control() };
const detachEditable = editable.attachHost(panel), controls = panel.children[0];
controls.children[0].listeners.get('click')(); controls.children[1].listeners.get('click')();
assert.deepEqual(calls, [[element, previous], [element, trailingText]]);
element.nextElementSibling = null;
controls.children[1].listeners.get('click')();
assert.match(errors[0], /sibling/);
detachEditable(); assert.equal(controls.removed, true);
editable.dispose();

const layerRoot = {}, afterParent = { parentNode: layerRoot };
parent.parentNode = layerRoot; parent.nextSibling = afterParent;
const operations = [];
const full = createHtmlFrameLayers(layerRoot, { getElement: () => element }, () => {}, {
  reorder() {}, insert: (...args) => operations.push(['insert', ...args]), duplicate: value => operations.push(['duplicate', value]),
  remove: value => operations.push(['remove', value]), move: (...args) => operations.push(['move', ...args])
});
const fullHost = new Control(); fullHost.ownerDocument = panel.ownerDocument;
const release = full.attachHost(fullHost), buttons = fullHost.children[0].children;
for (const index of [2, 3, 4, 5, 6, 7, 8, 9]) buttons[index].listeners.get('click')();
assert.deepEqual(operations, [['insert', element, 'element', 'div'], ['insert', element, 'element', 'img'], ['insert', parent, 'element', 'div', element],
  ['insert', parent, 'element', 'div', undefined], ['duplicate', element], ['remove', element],
  ['move', element, previous], ['move', element, layerRoot, afterParent]]);
release(); full.dispose();
