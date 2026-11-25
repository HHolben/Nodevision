// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMixerState.test.mjs
// These tests verify that transient mixer controls calculate independent track gains and never modify the MIDI document. They cover simultaneous solos, mute precedence, invalid volume, and isolation between document instances.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiMixerState } from './MidiMixerState.mjs';

test('mixer settings are independent, temporary, and respect mute and multiple solos', () => {
  const tracks = [{}, {}, {}], doc = { tracks, modified: false }, other = createMidiMixerState(doc);
  const mixer = createMidiMixerState(doc);
  mixer.set(tracks[0], { volume: 64, solo: true });
  mixer.set(tracks[1], { solo: true, mute: true });
  assert.equal(mixer.gain(tracks[0]), 64 / 127);
  assert.equal(mixer.gain(tracks[1]), 0);
  assert.equal(mixer.gain(tracks[2]), 0);
  mixer.set(tracks[1], { mute: false });
  assert.equal(mixer.gain(tracks[1]), 100 / 127);
  assert.equal(other.get(tracks[0]).volume, 100);
  assert.equal(doc.modified, false);
  assert.throws(() => mixer.set(tracks[0], { volume: 128 }), /0 to 127/);
});
test('mixer subscribers can observe and stop observing local changes', () => {
  const track = { index: 0 }, mixer = createMidiMixerState({ tracks: [track] }), changes = [];
  const unsubscribe = mixer.subscribe(index => changes.push(index));
  mixer.set(track, { volume: 12 }); unsubscribe(); mixer.set(track, { mute: true });
  assert.deepEqual(changes, [0]);
});
