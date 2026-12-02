// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerClefs.test.mjs
// These tests verify that the standalone viewer resolves serialized track clefs and that VexFlow positions known pitches for each supported clef. They also exercise legacy metadata fallback without changing MIDI pitches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VexFlow as VF } from '../../../../lib/vexflow/build/esm/entry/vexflow.js';
import { viewerTrackClefs } from './MidiViewerClefs.mjs';
import { parseMidiDocument, serializeMidiDocument } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { createMidiHistory } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs';

const chunk = events => [77,84,114,107,0,0,0,events.length,...events];
const bytes = () => Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,
  ...chunk([0,144,64,90,96,128,64,0,0,255,47,0]),
  ...chunk([0,145,43,90,96,129,43,0,0,255,47,0])]).buffer;

test('viewer uses serialized per-track clefs and treble for legacy and automatic assignments', () => {
  const doc = parseMidiDocument(bytes()), history = createMidiHistory(doc);
  assert.deepEqual(viewerTrackClefs(bytes()), ['treble','treble']);
  history.setClef(doc.tracks[1], 'bass');
  const saved = serializeMidiDocument(doc), reopened = parseMidiDocument(saved);
  assert.deepEqual(viewerTrackClefs(saved), ['treble','bass']);
  assert.deepEqual(reopened.notes.map(note => note.on.data[1]), [64,43]);
  history.setClef(doc.tracks[0], 'alto'); history.setClef(doc.tracks[1], 'tenor');
  assert.deepEqual(viewerTrackClefs(serializeMidiDocument(doc)), ['alto','tenor']);
});

test('VexFlow uses each selected clef when positioning reference pitches', () => {
  for (const [clef, key, line] of [['treble','e/4',1],['treble','g/4',2],['treble','f/5',5],
    ['bass','g/2',1],['bass','b/2',2],['bass','a/3',5],['alto','c/4',3],['tenor','c/4',4]]) {
    assert.equal(new VF.StaveNote({ clef, keys:[key], duration:'q' }).getKeyProps()[0].line, line);
  }
});
