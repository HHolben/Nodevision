// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPrograms.test.mjs
// These tests exercise General MIDI program assignments and reversible changes to canonical MIDI events. They verify that editing a channel leaves unrelated notes, later programs, and tracks intact through serialization and history replay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIDI_INSTRUMENTS, instrumentForProgram } from './MidiInstruments.mjs';
import { channelTracks, trackChannels } from './MidiPrograms.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';

const chunk = bytes => [77, 84, 114, 107, 0, 0, 0, bytes.length, ...bytes];
function fixture() {
  return parseMidiDocument(Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 1, 0, 2, 0, 96,
    ...chunk([0, 192, 5, 0, 144, 60, 91, 96, 128, 60, 20, 0, 192, 6, 0, 255, 47, 0]),
    ...chunk([0, 144, 64, 80, 0, 145, 67, 70, 96, 128, 64, 0, 0, 129, 67, 0, 0, 255, 47, 0])]).buffer);
}
test('registry uses zero-based bytes and one-based General MIDI display numbers', () => {
  assert.deepEqual(MIDI_INSTRUMENTS.map(x => [x.programByte, x.gmNumber]), [[0, 1], [9, 10], [12, 13], [42, 43], [52, 53]]);
  assert.equal(instrumentForProgram(42).id, 'cello');
  assert.equal(instrumentForProgram(127), null);
});
test('program changes preserve later events and unrelated tracks across save and history', () => {
  const doc = fixture(), original = new Uint8Array(serializeMidiDocument(doc)), history = createMidiHistory(doc);
  assert.deepEqual(trackChannels(doc.tracks[1]), [0, 1]);
  assert.equal(channelTracks(doc, 0, doc.tracks[0]).length, 2);
  assert.equal(history.setInitialProgram(doc.tracks[0], 0, 42), true);
  const reopened = parseMidiDocument(serializeMidiDocument(doc));
  assert.deepEqual(reopened.tracks[0].events.filter(e => e.data[0] === 192).map(e => [e.tick, e.data[1]]), [[0, 42], [96, 6]]);
  assert.deepEqual(reopened.chunks[1].raw, doc.chunks[1].raw);
  history.undo(); assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), original);
  history.redo(); assert.equal(parseMidiDocument(serializeMidiDocument(doc)).tracks[0].events[0].data[1], 42);
});
test('new programs precede notes, no-op changes do not enter history, and percussion is rejected', () => {
  const doc = fixture(), history = createMidiHistory(doc), track = doc.tracks[1];
  assert.equal(history.setInitialProgram(track, 1, 12), true);
  assert.equal(history.setInitialProgram(track, 1, 12), false);
  const events = parseMidiDocument(serializeMidiDocument(doc)).tracks[1].events;
  assert.equal(events[0].data[0], 193);
  assert.throws(() => history.setInitialProgram(track, 9, 42), /percussion/);
  history.undo(); assert.equal(history.canUndo, false);
  history.redo(); assert.equal(parseMidiDocument(serializeMidiDocument(doc)).tracks[1].events[0].data[1], 12);
});
