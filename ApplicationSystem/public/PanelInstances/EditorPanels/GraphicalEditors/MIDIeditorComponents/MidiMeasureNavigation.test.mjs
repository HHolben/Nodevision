// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMeasureNavigation.test.mjs
// These tests verify measure numbering through meter changes and navigation to canonical positions without editing MIDI data or changing playback state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measureTickForNumber, measureMarks } from './MidiMultiLayout.mjs';
import { installMeasureNavigation } from './MidiMeasureNavigation.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { insertionBoundary } from './MidiInsertionCursor.mjs';

test('measure numbering includes a shortened measure at a meter change', () => {
  const doc = { division: 96, tracks: [{ events: [{ tick: 500, data: [255, 88, 4, 3, 2, 24, 8] }] }] };
  assert.deepEqual([1, 2, 3, 4, 5].map(number => measureTickForNumber(doc, number)), [0, 384, 500, 788, 1076]);
  assert.deepEqual(measureMarks(doc, 1300, 400).map(mark => [mark.tick, mark.number]), [[500, 3], [788, 4], [1076, 5]]);
  assert.equal(measureTickForNumber(doc, 0), null);
});

test('measure navigation moves the caret and viewport without modifying the score', () => {
  const previous = globalThis.document, elements = [];
  globalThis.document = { createElement() { const node = { style: {}, dataset: {}, children: [], appendChild(child) { this.children.push(child); }, append(...items) { this.children.push(...items); }, addEventListener(type, handler) { this[type] = handler; }, setCustomValidity() {}, reportValidity() {} }; elements.push(node); return node; } };
  try {
    const doc = parseMidiDocument(createCelloStudyFixture()), track = doc.tracks[0], original = doc.notes.map(note => [note.on.tick, note.off.tick]);
    let scroll = 0, clear = 0;
    const state = { midiDocument: doc, scoreTrack: track, currentNotesData: doc.noteOrder.range(track, 0, doc.noteOrder.count(track)), multitrackLayout: {}, midiRoot: { focus() {} } };
    const wrapper = { appendChild() {} };
    installMeasureNavigation(wrapper, state, { clearNoteSelection() { clear++; }, cursorSnapshotAt: rank => insertionBoundary(doc, track, rank), refreshNoteHighlights() {}, updateInsertionCursor() {}, scrollCaretIntoView() { scroll++; } });
    const input = elements[2], button = elements[3]; input.value = '6'; button.click();
    assert.equal(state.insertionCursor.tick, 1920); assert.equal(scroll, 1); assert.equal(clear, 1);
    input.value = '100'; button.click(); assert.equal(state.insertionCursor.tick, 1920);
    assert.deepEqual(doc.notes.map(note => [note.on.tick, note.off.tick]), original);
  } finally { globalThis.document = previous; }
});
