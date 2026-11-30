// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorSelection.test.mjs
// These tests verify independent editor selection, range anchors, and cursor snapshots. They ensure selected note identities are resolved through the owning track without affecting another editor instance.
import assert from 'node:assert/strict';
import { createMidiEditorSelection } from './MidiEditorSelection.mjs';

// Use a deterministic note index to exercise selection without mounting a score.
const track = {}, notes = Array.from({ length: 3 }, (_, id) => ({ note: { id, track } }));
const document = { noteOrder: { byId: id => notes[id]?.note, rank: note => notes.findIndex(item => item.note === note) } };
let cursor = { rank: 0 };
const create = () => createMidiEditorSelection({ getDocument: () => document, getTrack: () => track,
  getNotes: () => notes, getCursor: () => cursor, setCursor: value => { cursor = value; } });
const first = create(), second = create();
first.selectSingleIndex(0); first.selectRangeToIndex(2);
assert.deepEqual(first.getSelectedIndices(), [0, 1, 2]);
assert.deepEqual(second.getSelectedIndices(), []);
const snapshot = first.selectionSnapshot();
first.clearNoteSelection(); cursor = { rank: 2 };
first.restoreSelection(snapshot);
assert.deepEqual(first.getSelectedIndices(), [0, 1, 2]);
assert.deepEqual(cursor, { rank: 0 });
assert.equal(first.state.type, 'note');

first.addIndexToSelection(1); assert.deepEqual(first.getSelectedIndices(), [0, 2]);
first.addIndexToSelection(1); assert.deepEqual(first.getSelectedIndices(), [0, 1, 2]);
