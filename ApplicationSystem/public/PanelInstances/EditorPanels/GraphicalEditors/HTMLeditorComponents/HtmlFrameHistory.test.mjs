// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameHistory.test.mjs
// This module tests bounded canonical history, branching, replay failure and cleanup.

import assert from 'node:assert/strict';
import { createHtmlFrameHistory } from './HtmlFrameHistory.mjs';

const replayed = [];
let fail = false;
const history = createHtmlFrameHistory((entry, direction) => { if (fail) throw Error('stale'); replayed.push([entry.after, direction]); }, { maxEntries: 2, maxBytes: 1024 });
const entry = value => ({ before: '', after: value });
history.record(entry('one')); history.record(entry('two')); history.record(entry('three'));
assert.equal(history.inspect().undoEntries, 2);
assert.equal(history.undo(), true); assert.equal(history.redo(), true);
assert.deepEqual(replayed, [['three', 'undo'], ['three', 'redo']]);
fail = true; assert.throws(() => history.undo(), /stale/); assert.equal(history.inspect().undoEntries, 2);
fail = false; history.undo(); history.record(entry('branch')); assert.equal(history.canRedo(), false);
history.record(entry('x'.repeat(1024))); assert.equal(history.canUndo(), false);
history.dispose(); history.dispose(); assert.equal(history.canRedo(), false);
assert.throws(() => history.record(entry('late')), /disposed/);

let time = 100;
const grouped = createHtmlFrameHistory(() => {}, { now: () => time });
const node = {}, caret = offset => ({ range: { start: [0], startOffset: offset, end: [0], endOffset: offset } });
grouped.record({ node, group: 'insertText', before: '', after: 'a', beforeSelection: caret(0), afterSelection: caret(1) });
time += 100;
grouped.record({ node, group: 'insertText', before: 'a', after: 'ab', beforeSelection: caret(1), afterSelection: caret(2) });
assert.equal(grouped.inspect().undoEntries, 1);
time += 100;
grouped.record({ node, group: 'insertText', before: 'ab', after: 'cab', beforeSelection: caret(0), afterSelection: caret(1) });
assert.equal(grouped.inspect().undoEntries, 2, 'moving the caret breaks a typing group');
time += 751;
grouped.record({ node, group: 'insertText', before: 'cab', after: 'cdab', beforeSelection: caret(1), afterSelection: caret(2) });
assert.equal(grouped.inspect().undoEntries, 3, 'a pause breaks a typing group');
grouped.boundary(); time += 1;
grouped.record({ node, group: 'insertText', before: 'cdab', after: 'cdeab', beforeSelection: caret(2), afterSelection: caret(3) });
assert.equal(grouped.inspect().undoEntries, 4, 'a save boundary prevents grouping across the saved state');
grouped.undo(); grouped.redo(); time += 1;
grouped.record({ node, group: 'insertText', before: 'cdeab', after: 'cdefab', beforeSelection: caret(3), afterSelection: caret(4) });
assert.equal(grouped.inspect().undoEntries, 5, 'history replay starts a new typing group');
grouped.dispose();

const structural = createHtmlFrameHistory(() => {}, { maxBytes: 1024 });
assert.equal(structural.record({ before: 1, after: 0, retainedBytes: 700 }), true);
assert.ok(structural.inspect().retainedBytes >= 700);
assert.equal(structural.record({ before: 1, after: 0, retainedBytes: 1200 }), false);
assert.equal(structural.canUndo(), false, 'an oversized subtree clears the bounded journal');
structural.dispose();
