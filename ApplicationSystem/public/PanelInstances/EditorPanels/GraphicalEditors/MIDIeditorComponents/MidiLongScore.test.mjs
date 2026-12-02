// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLongScore.test.mjs
// These tests verify that a substantial multitrack score retains distant edits, notation metadata, track ends and complete note timing across history and serialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { longScoreFixture } from '../../../../../../scripts/midi-m22-fixtures.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createPublishedLayout } from './MidiPublishedLayout.mjs';
import { resolvedClef } from './MidiClefs.mjs';

test('1024-measure multitrack fixture survives distant edits, history and reopening', () => {
  const doc = parseMidiDocument(longScoreFixture(1024, 3)), originalCount = doc.notes.length;
  const track = doc.tracks[0], notes = doc.noteOrder.range(track, 0, doc.noteOrder.count(track));
  const selected = [notes[0], notes[Math.floor(notes.length / 2)], notes.at(-1)];
  const pitches = selected.map(note => note.on.data[1]), times = doc.notes.map(note => [note.on.tick, note.off.tick]);
  const history = createMidiHistory(doc);
  for (const [index, note] of selected.entries()) history.edit([{ note, pitch: pitches[index] + 1 }]);
  history.undo(); assert.equal(selected.at(-1).on.data[1], pitches.at(-1));
  history.redo(); assert.equal(selected.at(-1).on.data[1], pitches.at(-1) + 1);
  const restored = parseMidiDocument(serializeMidiDocument(doc));
  assert.equal(restored.notes.length, originalCount);
  assert.deepEqual(restored.notes.map(note => [note.on.tick, note.off.tick]), times);
  assert.deepEqual(restored.tracks.map(resolvedClef), ['treble', 'alto', 'bass']);
  assert.equal(restored.rests.filter(rest => !rest.deleted).length, 1);
  const layout = createPublishedLayout(restored, { isVisible: () => true }, 800);
  assert.equal(layout.systems.at(-1).end, 1024 * 4 * restored.division);
  assert.equal(layout.systems.at(-1).measures.at(-1).number, 1024);
});
