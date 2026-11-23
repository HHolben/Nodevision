import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMidiDocument, parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';

test('first note, undo, redo and deletion preserve a valid empty document', () => {
  const doc = createEmptyMidiDocument(), history = createMidiHistory(doc);
  const original = new Uint8Array(serializeMidiDocument(doc));
  assert.equal(doc.notes.length, 0);
  const note = history.insert(null, 60, 480);
  assert.equal(history.dirty, true);
  assert.deepEqual([note.on.tick, note.off.tick, ...note.on.data], [0, 480, 0x90, 60, 100]);
  let saved = parseMidiDocument(serializeMidiDocument(doc));
  assert.equal(saved.notes.length, 1);
  assert.ok(saved.tracks[0].endEvent.tick >= 480);
  history.undo();
  assert.equal(history.dirty, false);
  assert.equal(doc.tracks[0].endEvent.tick, 0);
  assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), original);
  history.redo();
  assert.equal(doc.tracks[0].endEvent.tick, 480);
  assert.equal(parseMidiDocument(serializeMidiDocument(doc)).notes.length, 1);
  history.edit([{note, delete:true}]);
  saved = parseMidiDocument(serializeMidiDocument(doc));
  assert.equal(saved.notes.length, 0);
  const next = history.insert(null, 67, 480);
  assert.equal(next.on.data[1], 67);
  history.undo();
  assert.equal(parseMidiDocument(serializeMidiDocument(doc)).notes.length, 0);
});

test('inserting without a selection remains forbidden when any track contains notes', () => {
  const doc = createEmptyMidiDocument(), history = createMidiHistory(doc);
  history.insert(null, 60, 480);
  assert.throws(() => history.insert(null, 62, 480), /Select a note/);
});

test('an initially empty score can append notes and undo each track-end extension', () => {
  const doc = createEmptyMidiDocument(), history = createMidiHistory(doc);
  const first = history.insert(null, 60, 480);
  history.insert(first, 62, 480);
  assert.equal(doc.tracks[0].endEvent.tick, 960);
  assert.equal(parseMidiDocument(serializeMidiDocument(doc)).notes.length, 2);
  history.undo();
  assert.equal(doc.tracks[0].endEvent.tick, 480);
  history.redo();
  assert.equal(doc.tracks[0].endEvent.tick, 960);
});

test('a track with an unmatched note event is not treated as an empty score', () => {
  const bytes = Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,8,0,0x90,60,80,0,0xff,0x2f,0]);
  const doc = parseMidiDocument(bytes.buffer);
  assert.throws(() => createMidiHistory(doc).insert(null, 60, 480), /unmatched/);
  assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), bytes);
});
