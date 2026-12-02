// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameStructure.test.mjs
// This module exercises structural frame transactions and history with the real canonical parser and projection doubles.

import assert from 'node:assert/strict';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';

const original = '<!doctype html><html><head></head><body><div>alpha</div><section>beta</section><object data="child.html"><script>keep()</script><embed src="media.bin"></object></body></html>';
const root = { childNodes: [], contains(node) {
  const has = value => value === node || value.childNodes?.some(has);
  return Boolean(has(this));
} };
let clipboardRange;
const nativeSelection = { rangeCount: 1, getRangeAt: () => clipboardRange, removeAllRanges() {}, addRange() {} };
root.ownerDocument = { defaultView: { getSelection: () => nativeSelection }, createRange: () => ({ setStart() {}, collapse() {} }) };
const selection = { clear() {}, selectElement(node) { this.selected = node; }, capture() {}, bookmark: () => null };
let prepared, failedBuilds = 0, saved, warning;
function copy(source, parent) {
  const attrs = new Map((source.attributes || []).map(attribute => [attribute.name, attribute.value]));
  const view = { nodeType: source.nodeType, localName: source.localName, namespaceURI: source.namespaceURI, data: source.data, parentNode: parent,
    getAttribute: name => attrs.get(name) ?? null, setAttribute: (name, value) => attrs.set(name, value), removeAttribute: name => attrs.delete(name),
    closest: () => null, attrs };
  view.childNodes = source.childNodes.map(child => copy(child, view));
  return view;
}
function protect(view, canonical) {
  view.childNodes = view.childNodes.map(child => {
    if (child.localName === 'object' || child.localName === 'embed') {
      const marker = { nodeType: 1, localName: 'span', parentNode: view, childNodes: [] };
      canonical.associateReplacement(child, marker);
      return marker;
    }
    protect(child, canonical); return child;
  });
}
class Observer { observe() {} takeRecords() { return []; } disconnect() {} }
const listeners = new Map();
const surface = { ready: Promise.resolve(), start() {}, assertCurrent() {}, root: () => root,
  head: () => ({}), hidden: () => ({}), setBase() {}, listen(_node, type, callback) { listeners.set(type, callback); } };
const session = createHtmlFrameDocument(surface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'revision', cloneBody: value => value, MutationObserver: Observer,
  saveRevision: async payload => { saved = payload.content; return { success: true }; },
  onUnsupported: error => { warning = error.message; },
  createCanonical: value => { prepared = createConfinedHtmlCanonical(value, 'frame-structure'); return prepared; },
  createSource: () => ({ get canonical() { return prepared.canonical; }, originalContent: original,
    load() {
      if (failedBuilds) { failedBuilds--; throw Error('projection construction failed'); }
      const canonical = prepared.canonical;
      canonical.resetProjection(); canonical.associateNode(prepared.body, root);
      root.childNodes = prepared.body.childNodes.map(source => {
        const view = copy(source, root);
        canonical.bindTree(source, view);
        if (source.localName === 'object') {
          const marker = { nodeType: 1, localName: 'span', parentNode: root, childNodes: [] };
          canonical.associateReplacement(view, marker); return marker;
        }
        protect(view, canonical); return view;
      });
    },
    serialize() {
      const render = node => node.nodeType === 3 ? node.data : `<${node.localName}${[...(node.attrs || [])].map(([name, value]) => ` ${name}="${value}"`).join('')}>${node.childNodes.map(render).join('') || 'content'}</${node.localName}>`;
      return `<!doctype html><html><head></head><body>${root.childNodes.map(render).join('')}</body></html>`;
    }, dispose() {} }), getSelection: () => selection
});
await session.open();
const canonical = prepared.canonical, objectId = canonical.idForProjection(root.childNodes[2]);
const pastedNode = root.childNodes[0].childNodes[0];
clipboardRange = { startContainer: pastedNode, endContainer: pastedNode, startOffset: 0, endOffset: 5 };
let prevented = false;
listeners.get('paste')({ isTrusted: true, cancelable: true, clipboardData: { types: ['text/plain'], getData: () => '<b>text</b>' },
  preventDefault() { prevented = true; } });
assert.equal(prevented, true); assert.match(session.html(), /&lt;b&gt;text&lt;\/b&gt;/);
assert.equal(session.history.undo(), true); assert.match(session.html(), /<div>alpha<\/div>/);
session.setAttribute(root.childNodes[0], 'aria-label', 'Readable label');
assert.match(session.html(), /aria-label="Readable label"/);
assert.equal(session.history.undo(), true); assert.doesNotMatch(session.html(), /aria-label=/);
assert.equal(session.history.redo(), true); assert.match(session.html(), /aria-label="Readable label"/);
assert.throws(() => session.setAttribute(root.childNodes[0], 'onclick', 'bad()'), /supported attribute/);
const staleAnchor = root.childNodes[0];
assert.equal(session.insert(root, 'element', 'div', staleAnchor), true);
assert.match(session.html(), /<body><div><\/div><div aria-label=/);
assert.throws(() => session.insert(root, 'element', 'div', staleAnchor), /not in this editor/);
assert.equal(session.history.undo(), true);
const objectInfo = session.inspect(root.childNodes[2]);
assert.equal(objectInfo.localName, 'object'); assert.equal(objectInfo.editable, false);
assert.deepEqual(objectInfo.attributes.map(attribute => [attribute.name, attribute.value]), [['data', 'child.html']]);
assert.equal(session.remove(root.childNodes[2]), true);
assert.throws(() => canonical.assertNode(objectId), /stale/);
assert.doesNotMatch(session.html(), /child.html/);
assert.equal(session.history.undo(), true); assert.equal(canonical.assertNode(objectId), true);
assert.match(session.html(), /<script>keep\(\)<\/script><embed src="media.bin">/);
assert.equal(session.history.redo(), true); assert.throws(() => canonical.assertNode(objectId), /stale/);
assert.equal(session.history.undo(), true);
assert.equal(session.duplicate(root.childNodes[2]), true);
const duplicateId = canonical.idForProjection(root.childNodes[3]);
assert.notEqual(duplicateId, objectId);
assert.equal((session.html().match(/child.html/g) || []).length, 2);
assert.ok(session.history.inspect().retainedBytes >= 1500);
assert.equal(session.history.undo(), true); assert.throws(() => canonical.assertNode(duplicateId), /stale/);
assert.equal(session.history.redo(), true); assert.equal(canonical.assertNode(duplicateId), true);
assert.equal(session.move(root.childNodes[2], root.childNodes[1]), true);
assert.equal(canonical.idForProjection(root.childNodes[1].childNodes[1]), objectId);
assert.equal(session.history.undo(), true); assert.equal(canonical.idForProjection(root.childNodes[2]), objectId);
assert.equal(session.history.redo(), true); assert.equal(canonical.idForProjection(root.childNodes[1].childNodes[1]), objectId);
assert.equal(session.insert(root.childNodes[0], 'element', 'div'), true);
const newDiv = root.childNodes[0].childNodes[1], newId = canonical.idForProjection(newDiv);
assert.equal(session.insert(newDiv, 'text', '<literal>'), true);
assert.match(session.html(), /&lt;literal&gt;/);
assert.equal(session.history.undo(), true); assert.doesNotMatch(session.html(), /&lt;literal&gt;/);
assert.equal(session.history.undo(), true); assert.throws(() => canonical.assertNode(newId), /stale/);
assert.equal(session.history.redo(), true); assert.equal(canonical.assertNode(newId), true);
const beforeFailure = session.html(), revision = session.revision;
failedBuilds = 1;
assert.throws(() => session.remove(root.childNodes[2]), /projection construction failed/);
assert.equal(session.html(), beforeFailure); assert.equal(session.revision, revision);
const priorHistory = session.history.inspect();
failedBuilds = 2;
assert.throws(() => session.remove(root.childNodes[2]), /projection construction failed/);
assert.equal(session.recoveryHtml(), beforeFailure);
assert.equal(session.revision, revision);
assert.deepEqual(session.history.inspect(), priorHistory);
assert.equal(session.isDirty, true, 'a failed rollback reconstruction leaves the session uncommitted');
assert.throws(() => session.html(), /uncommitted/);
session.rebuildProjection();
assert.equal(session.html(), beforeFailure);
assert.throws(() => session.move(root.childNodes[1], root.childNodes[1]), /itself|descendant/);
while (root.childNodes.length) session.remove(root.childNodes[0]);
assert.match(session.html(), /<body><\/body>/, 'an explicit deletion may intentionally empty the body');
assert.equal(session.history.undo(), true); assert.doesNotMatch(session.html(), /<body><\/body>/);
assert.equal(session.history.redo(), true); assert.match(session.html(), /<body><\/body>/);
assert.equal((await session.save()).success, true); assert.match(saved, /<body><\/body>/);
session.insert(root, 'element', 'div');
session.insert(root.childNodes[0], 'text', 'x'.repeat(1_050_000));
assert.equal(session.history.canUndo(), false);
assert.match(warning, /exceeded the undo history limit/);
assert.equal(session.isDirty, true);
session.dispose();
