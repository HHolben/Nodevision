// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameNativeInput.test.mjs
// This module tests supported native input boundaries and rejection of unrelated mutations with event doubles.

import assert from 'node:assert/strict';
import { installHtmlFrameNativeInput } from './HtmlFrameNativeInput.mjs';

function fixture() {
  const events = new Map(), records = [], failures = [], unsupported = [], commits = [];
  const node = { nodeType: 3, data: 'before', parentElement: { closest: () => null } };
  const root = { contains: value => value === node };
  const observer = { takeRecords: () => records.splice(0) };
  const native = installHtmlFrameNativeInput({ surface: { root: () => root, listen(_root, type, callback) { events.set(type, callback); } },
    observer, beforeEdit() {}, commit: (...args) => commits.push(args), reject: error => failures.push(error.message),
    unsupported: error => unsupported.push(error.message) });
  function before(type = 'insertText', trusted = true) {
    let prevented = false;
    const range = { startContainer: node, endContainer: node, startOffset: 0, endOffset: node.data.length };
    events.get('beforeinput')({ isTrusted: trusted, inputType: type, data: 'after', cancelable: true,
      getTargetRanges: () => [range], preventDefault() { prevented = true; } });
    return prevented;
  }
  return { events, records, failures, unsupported, commits, node, native, before };
}
const f = fixture();
assert.equal(f.before(), false);
f.node.data = 'after'; f.records.push({ type: 'characterData', target: f.node });
f.events.get('input')({ isTrusted: true });
assert.deepEqual(f.commits, [[f.node, 'before', undefined, 'insertText']]); assert.equal(f.failures.length, 0);
assert.equal(f.before('insertFromPaste'), true); assert.equal(f.unsupported.length, 1);
assert.equal(f.before('insertText', false), true); assert.equal(f.unsupported.length, 2);
assert.equal(f.before(), false);
f.node.data = 'changed'; f.records.push({ type: 'characterData', target: f.node }, { type: 'attributes', target: {} });
f.events.get('input')({ isTrusted: true });
assert.equal(f.commits.length, 1); assert.match(f.failures.at(-1), /could not be safely synchronized/);
const unsolicited = fixture();
unsolicited.events.get('input')({ isTrusted: false });
assert.equal(unsolicited.commits.length, 0); assert.match(unsolicited.failures[0], /could not be safely synchronized/);
const mismatch = fixture(); mismatch.before(); mismatch.node.data = 'unrelated';
mismatch.records.push({ type: 'characterData', target: mismatch.node }); mismatch.events.get('input')({ isTrusted: true });
assert.equal(mismatch.commits.length, 0); assert.match(mismatch.failures[0], /could not be safely synchronized/);
const external = fixture();
external.native.mutations([{ type: 'attributes', target: {} }]);
assert.match(external.failures[0], /outside an authorized edit/);
const canceled = fixture();
const canceledRange = { startContainer: canceled.node, endContainer: canceled.node, startOffset: 0, endOffset: canceled.node.data.length };
const canceledEvent = { isTrusted: true, inputType: 'insertText', data: 'after', cancelable: true,
  getTargetRanges: () => [canceledRange], preventDefault() { this.defaultPrevented = true; } };
canceled.events.get('beforeinput')(canceledEvent); assert.equal(canceled.native.pending, true);
canceledEvent.preventDefault(); await Promise.resolve();
assert.equal(canceled.native.pending, false); assert.equal(canceled.failures.length, 0);
const disposed = fixture();
const disposedRange = { startContainer: disposed.node, endContainer: disposed.node, startOffset: 0, endOffset: disposed.node.data.length };
const disposedEvent = { isTrusted: true, inputType: 'insertText', data: 'after', cancelable: true,
  getTargetRanges: () => [disposedRange], preventDefault() { this.defaultPrevented = true; } };
disposed.events.get('beforeinput')(disposedEvent); disposedEvent.preventDefault();
disposed.records.push({ type: 'characterData', target: disposed.node }); disposed.native.clear(); await Promise.resolve();
assert.equal(disposed.failures.length, 0, 'disposing the pending edit suppresses its late callback');
