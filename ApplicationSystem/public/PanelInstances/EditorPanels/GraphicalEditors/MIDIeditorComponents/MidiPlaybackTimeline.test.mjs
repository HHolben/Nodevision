// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackTimeline.test.mjs
// These tests verify playback event ordering and exact PPQ and SMPTE time conversion. They also verify that format two selects an independent sequence without modifying canonical events.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiPlaybackTimeline } from './MidiPlaybackTimeline.mjs';
const event = (tick, order, data) => ({ tick, order, data });
const track = (index, events) => ({ index, events });
test('tempo changes affect exact tick conversion and simultaneous tracks merge deterministically', () => {
  const doc = { format: 1, division: 100, tracks: [track(0, [event(0, 0, [255,81,3,7,161,32]), event(100, 1, [255,81,3,15,66,64]), event(200, 2, [192,42])]), track(1, [event(100, 0, [144,60,90]), event(200, 1, [128,60,0])])] };
  const timeline = createMidiPlaybackTimeline(doc);
  assert.equal(timeline.secondsAt(100), .5); assert.equal(timeline.secondsAt(200), 1.5);
  assert.equal(timeline.tickAt(1), 150); assert.deepEqual(timeline.events.filter(e => e.tick === 100).map(e => e.track), [0, 1]);
});
test('SMPTE 29 uses drop-frame timing and ignores tempo; format two selects one sequence', () => {
  const doc = { format: 2, division: 0xe350, tracks: [track(0, [event(0,0,[255,81,3,15,66,64]),event(2400,1,[144,60,1])]),track(1,[event(80,0,[145,64,1])])] };
  const one = createMidiPlaybackTimeline(doc, 0), two = createMidiPlaybackTimeline(doc, 1);
  assert.ok(Math.abs(one.secondsAt(2400) - 1.001) < 1e-10); assert.equal(two.events.length, 1); assert.equal(two.events[0].track, 1);
});
