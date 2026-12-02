// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameReorder.test.mjs
// This module tests canonical sibling reordering, retained objects, history and failed projection recovery.

import assert from 'node:assert/strict';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';

const original = '<!doctype html><html><head></head><body><div>first</div><object data="child.html"><script>keep()</script><embed src="media.bin"></object></body></html>';
const root = { childNodes: [], contains(node) {
  const contains = parent => parent === node || parent.childNodes?.some(contains);
  return contains(this);
} };
const selection = { clear() {}, selectElement(node) { this.selected = node; }, capture() {}, bookmark: () => null };
let failBuild = false;
function viewFor(source, parent = null) {
  const view = { nodeType: source.nodeType, localName: source.localName, namespaceURI: source.namespaceURI, data: source.data, parentNode: parent };
  view.childNodes = source.childNodes.map(child => viewFor(child, view));
  return view;
}
class Observer { observe() {} takeRecords() { return []; } disconnect() {} }
const surface = { ready: Promise.resolve(), start() {}, assertCurrent() {}, root: () => root,
  head: () => ({}), hidden: () => ({}), setBase() {}, listen() {} };
const session = createHtmlFrameDocument(surface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'revision', cloneBody: value => value, MutationObserver: Observer,
  createCanonical: source => createConfinedHtmlCanonical(source, 'reorder-test'),
  createSource: () => {
    let prepared;
    return {
      get canonical() { return prepared.canonical; }, get originalContent() { return original; },
      load(_content, next) {
        if (failBuild) { failBuild = false; throw Error('projection construction failed'); }
        prepared = next;
        const canonical = prepared.canonical;
        canonical.resetProjection(); canonical.associateNode(prepared.body, root);
        root.childNodes = prepared.body.childNodes.map(source => {
          const view = viewFor(source, root);
          canonical.bindTree(source, view);
          if (source.localName !== 'object') return view;
          const placeholder = { nodeType: 1, localName: 'span', parentNode: root, childNodes: [] };
          canonical.associateReplacement(view, placeholder);
          return placeholder;
        });
      },
      serialize: () => {
        const render = node => node.nodeType === 3 ? node.data : `<${node.localName}>${node.childNodes.map(render).join('') || 'content'}</${node.localName}>`;
        return `<!doctype html><html><head></head><body>${root.childNodes.map(render).join('')}</body></html>`;
      },
      dispose() {}
    };
  }, getSelection: () => selection
});
await session.open();
const initialObject = root.childNodes[1];
assert.equal(session.reorder(initialObject, root.childNodes[0]), true);
assert.throws(() => session.reorder(initialObject, null), /projected element/);
assert.match(session.html(), /<body><object data="child.html"><script>keep\(\)<\/script><embed src="media.bin"><\/object><div>first<\/div>/);
assert.notEqual(selection.selected, initialObject);
assert.equal(selection.selected.localName, 'span');
assert.equal(session.isDirty, true);
assert.equal(session.history.undo(), true);
assert.match(session.html(), /<div>first<\/div><object/);
assert.equal(session.isDirty, false);
assert.equal(session.history.redo(), true);
assert.match(session.html(), /<body><object/);
const beforeFailure = session.html();
const revisionBeforeFailure = session.revision;
failBuild = true;
assert.throws(() => session.reorder(root.childNodes[0], null), /projection construction failed/);
assert.equal(session.html(), beforeFailure);
assert.equal(session.revision, revisionBeforeFailure);
assert.equal(session.isDirty, true);
assert.throws(() => session.reorder(root.childNodes[0], { parentNode: {} }), /sibling/);
session.setText(root.childNodes[1].childNodes[0], 'second');
session.reorder(root.childNodes[0], null);
assert.equal(session.history.undo(), true);
assert.equal(session.history.undo(), true);
assert.match(session.html(), /<div>first<\/div>/, 'text history resolves the rebuilt canonical identity');
assert.equal(session.history.redo(), true);
assert.match(session.html(), /<div>second<\/div>/);
session.dispose();
