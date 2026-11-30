// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythmMovement.test.mjs
// This file verifies MIDI time transactions and rhythm interpretation without changing unrelated track data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { createThreeTrackFixture } from './MidiMultiFixture.mjs';
import { interpretDuration, silenceSegments } from './MidiRhythm.mjs';

test('moving multiple notes preserves duration, timing, track, velocity and history', () => {
  const doc = parseMidiDocument(createThreeTrackFixture()), history = createMidiHistory(doc);
  const notes = doc.noteOrder.range(doc.tracks[0], 0, 2), other = doc.notes.find(n => n.track === doc.tracks[1]);
  const before = notes.map(n => [n.on.tick,n.off.tick,n.on.data[1],n.on.data[2],n.on.data[0]]), otherTick = other.on.tick;
  history.edit(notes.map(n => ({note:n, tick:n.on.tick + 192})), {});
  assert.deepEqual(notes.map(n => n.on.tick), before.map(n => n[0] + 192));
  assert.deepEqual(notes.map(n => n.off.tick - n.on.tick), before.map(n => n[1] - n[0]));
  assert.deepEqual(notes.map(n => [n.on.data[1],n.on.data[2],n.on.data[0]]), before.map(n => n.slice(2)));
  assert.equal(other.on.tick, otherTick);
  history.undo(); assert.deepEqual(notes.map(n => n.on.tick), before.map(n => n[0]));
  history.redo(); assert.deepEqual(notes.map(n => n.on.tick), before.map(n => n[0] + 192));
  assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).notes.filter(n => n.track.index === 0 && n.on.tick < 384 && [76,78].includes(n.on.data[1])).map(n => n.on.tick), before.map(n => n[0] + 192));
  assert.throws(() => history.edit([{note:notes[0],tick:-1}]), /position/);
});

test('duration display and silence reflect PPQ and sustained notes', () => {
  for (const [ticks, value] of [[384,'w'],[288,'hd'],[192,'h'],[144,'qd'],[96,'q'],[72,'8d'],[48,'8'],[24,'16']]) assert.equal(interpretDuration(ticks,96),value);
  const doc = parseMidiDocument(createThreeTrackFixture()), track = doc.tracks[1];
  const rests = silenceSegments(doc,track,0,1536);
  assert.ok(rests.some(r => r.tick === 768 && r.wholeMeasure));
  assert.ok(rests.some(r => r.tick === 192 && r.duration === 'h'));
  assert.ok(!rests.some(r => r.tick < 192));
});
