// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFramePaste.test.mjs
// This module tests controlled plain-text paste and refusal of unsupported or untrusted clipboard operations.

import assert from 'node:assert/strict';
import { installHtmlFramePaste } from './HtmlFramePaste.mjs';

const node = { nodeType: 3, data: 'abc', parentElement: { closest: () => null } };
let range = { startContainer: node, endContainer: node, startOffset: 1, endOffset: 2 }, committed = [], errors = [], rejected = [];
const selection = { rangeCount: 1, getRangeAt: () => range, removeAllRanges() {}, addRange(value) { this.caret = value; } };
const root = { contains: value => value === node, ownerDocument: { defaultView: { getSelection: () => selection },
  createRange: () => ({ setStart(target, offset) { this.target = target; this.offset = offset; }, collapse() {} }) } };
const listeners = new Map();
installHtmlFramePaste({ surface: { root: () => root, listen(_root, type, fn) { listeners.set(type, fn); } },
  commit(target, value) { committed.push(value); target.data = value; }, reject: error => rejected.push(error.message), unsupported: error => errors.push(error.message) });
function paste(text, settings = {}) {
  let prevented = false;
  listeners.get('paste')({ isTrusted: true, cancelable: true, clipboardData: { types: ['text/plain'], getData: () => text },
    preventDefault() { prevented = true; }, ...settings });
  return prevented;
}
assert.equal(paste('<img onerror=alert(1)>'), true);
assert.equal(node.data, 'a<img onerror=alert(1)>c');
assert.equal(selection.caret.target, node); assert.equal(selection.caret.offset, 23);
const count = committed.length;
assert.equal(paste('first\nsecond'), true); assert.equal(committed.length, count); assert.match(errors.at(-1), /clipboard content is unchanged/);
assert.equal(paste('x', { isTrusted: false }), true); assert.equal(committed.length, count);
assert.equal(paste('x', { clipboardData: { types: ['text/html'], getData: () => '<b>x</b>' } }), true);
listeners.get('compositionstart')();
assert.equal(paste('x'), true); assert.match(errors.at(-1), /composition/);
listeners.get('compositionend')();
range = { startContainer: node, endContainer: { nodeType: 3 }, startOffset: 0, endOffset: 0 };
assert.equal(paste('x'), true); assert.equal(committed.length, count);
node.data = '😀'; range = { startContainer: node, endContainer: node, startOffset: 1, endOffset: 1 };
assert.equal(paste('x'), true); assert.match(errors.at(-1), /Unicode/); assert.equal(node.data, '😀');
assert.equal(paste('x', { cancelable: false }), false); assert.match(rejected.at(-1), /uncommitted/);
