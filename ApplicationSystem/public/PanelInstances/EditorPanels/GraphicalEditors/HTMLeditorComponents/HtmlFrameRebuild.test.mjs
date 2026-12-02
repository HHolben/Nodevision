// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameRebuild.test.mjs
// This module tests production frame reconstruction, history identity remapping and failed-rebuild recovery.

import assert from 'node:assert/strict';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';

const original = '<!doctype html><html><head></head><body>first</body></html>';
const render = value => `<!doctype html><html><head></head><body>${value}</body></html>`;
const root = { contains: node => node === root.child };
const state = { text: 'first' };
let observer, failLoad = false, clears = 0;
class Observer {
  constructor() { this.records = []; observer = this; }
  observe() {}
  takeRecords() { return this.records.splice(0); }
  disconnect() {}
}
const surface = { ready: Promise.resolve(), start() {}, assertCurrent() {}, root: () => root, head: () => ({}), hidden: () => ({}),
  setBase() {}, listen() {} };
const canonical = {
  html: () => render(state.text), idForProjection: node => root.contains(node) ? 'node-one' : null,
  projectionForId: id => id === 'node-one' ? root.child : null,
  transact(operation, synchronize, validate) {
    if (operation.expected !== state.text) throw Error('preimage');
    const before = state.text; state.text = operation.value;
    try { validate(render(state.text)); synchronize(); } catch (error) { state.text = before; throw error; }
    return before !== state.text;
  }
};
const session = createHtmlFrameDocument(surface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'revision', cloneBody: node => ({ text: node.child.data }), MutationObserver: Observer,
  createCanonical: () => ({ canonical, originalContent: original, dispose() {} }),
  createSource: () => ({ canonical, originalContent: original,
    load() {
      if (failLoad) throw Error('projection failed');
      root.child = { nodeType: 3, data: state.text, parentElement: { closest: () => null } };
    },
    serialize: clone => render(clone.text), dispose() {} }),
  getSelection: () => ({ capture() {}, bookmark: () => null, clear() { clears++; } })
});
await session.open();
const initial = root.child;
session.setText(initial, 'second');
root.child.data = 'uncommitted'; observer.records.push({ type: 'characterData', target: root.child });
session.rebuildProjection();
assert.equal(clears, 1);
assert.notEqual(root.child, initial);
assert.equal(root.child.data, 'second');
assert.match(session.html(), /second/);
assert.equal(session.history.undo(), true);
assert.match(session.html(), /first/);
assert.equal(session.history.redo(), true);
assert.match(session.html(), /second/);
failLoad = true;
assert.throws(() => session.rebuildProjection(), /projection failed/);
assert.match(session.recoveryHtml(), /second/);
assert.equal(session.isDirty, true);
failLoad = false;
session.rebuildProjection();
assert.match(session.html(), /second/);
assert.equal(session.isDirty, true, 'the committed edit still differs from the disk revision');
session.dispose();
