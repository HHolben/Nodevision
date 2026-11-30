// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCompatibility.test.mjs
// This module verifies that unsupported MIDI time models are rejected by the score editor while their canonical bytes remain available for lossless round trips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertMidiScoreCompatibility } from './MidiEditorCompatibility.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';

test('score compatibility distinguishes synchronized PPQN from unsupported timing', () => {
  const bytes = Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,1,1,224,77,84,114,107,0,0,0,4,0,255,47,0]);
  assert.doesNotThrow(() => assertMidiScoreCompatibility(parseMidiDocument(bytes.buffer)));
  for (const [offset, value, message] of [[9, 2, /Format 2/], [12, 0xe7, /SMPTE/]]) {
    const fixture = bytes.slice(); fixture[offset] = value;
    const doc = parseMidiDocument(fixture.buffer);
    assert.throws(() => assertMidiScoreCompatibility(doc), message);
    assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), fixture);
  }
});
