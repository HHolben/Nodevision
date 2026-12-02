// Nodevision/ApplicationSystem/public/utils/midiPreviewLongScore.test.mjs
// This test verifies that the viewer's unbounded note-range request can read a track beyond the old preview limit without overflowing JavaScript's function argument limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractNoteRangesFromMIDI } from './midiPreview.mjs';

test('a single track with more than 200,000 notes remains complete', () => {
  const count = 200001, events = new Uint8Array(count * 8 + 4);
  for (let i = 0; i < count; i++) events.set([0, 0x90, 60, 80, 1, 0x80, 60, 0], i * 8);
  events.set([0, 255, 47, 0], count * 8);
  const bytes = new Uint8Array(22 + events.length);
  bytes.set([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 224, 77, 84, 114, 107]);
  new DataView(bytes.buffer).setUint32(18, events.length); bytes.set(events, 22);
  const result = extractNoteRangesFromMIDI(bytes.buffer, { maxNotes: Infinity });
  assert.equal(result.notes.length, count);
  assert.equal(result.notes.at(-1).startTick, count - 1);
});
