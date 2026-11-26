// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEditorSelection.test.mjs
// Tests selection invalidation and explicit recovery using the editor-owned selection contract.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHtmlEditorSelection } from './HtmlEditorSelection.mjs';

function fixture() {
  const doc = new EventTarget();
  const root = new EventTarget();
  const owned = new Set([root]);
  root.ownerDocument = doc;
  root.contains = node => owned.has(node);
  root.focus = () => {};
  let nativeRange = null;
  const native = { get rangeCount() { return nativeRange ? 1 : 0; },
    getRangeAt: () => nativeRange, removeAllRanges() { nativeRange = null; },
    addRange(next) { nativeRange = next; } };
  doc.defaultView = { getSelection: () => native };
  const setRange = (node, offset = 0) => {
    nativeRange = { startContainer: node, endContainer: node, startOffset: offset, endOffset: offset,
      cloneRange() { return { ...this }; } };
  };
  const child = { nodeType: 3, parentElement: root };
  root.nodeType = 1;
  owned.add(child);
  return { root, doc, child, owned, setRange };
}

test('passive capture cannot revive a detached selection but explicit input can establish a root caret', () => {
  const f = fixture();
  const selection = createHtmlEditorSelection(f.root);
  f.setRange(f.child, 2);
  assert.equal(selection.capture(), true);
  f.owned.delete(f.child);
  f.setRange(f.root, 0);
  assert.equal(selection.capture({ preserveInvalidated: true }), false);
  f.doc.dispatchEvent(new Event('selectionchange'));
  assert.equal(selection.getRange(), null);
  f.root.dispatchEvent(new Event('mouseup'));
  assert.equal(selection.getRange().startContainer, f.root);
  selection.dispose();
});

test('passive selection changes retain connected selections and disposal stops capture', () => {
  const f = fixture();
  const selection = createHtmlEditorSelection(f.root);
  f.setRange(f.child, 1);
  f.doc.dispatchEvent(new Event('selectionchange'));
  assert.equal(selection.getRange().startOffset, 1);
  f.setRange(f.child, 2);
  f.doc.dispatchEvent(new Event('selectionchange'));
  assert.equal(selection.getRange().startOffset, 2);
  selection.dispose();
  assert.equal(selection.getRange(), null);
});

test('connected endpoint relocation invalidates the captured range', () => {
  const f = fixture();
  const selection = createHtmlEditorSelection(f.root);
  let savedRange;
  f.setRange(f.child, 1);
  const native = f.doc.defaultView.getSelection();
  const original = native.getRangeAt();
  original.cloneRange = () => (savedRange = { ...original });
  assert.equal(selection.capture(), true);
  savedRange.startContainer = f.root;
  savedRange.endContainer = f.root;
  assert.equal(selection.getRange(), null);
  f.setRange(f.root, 0);
  assert.equal(selection.capture({ preserveInvalidated: true }), false);
  selection.dispose();
});
