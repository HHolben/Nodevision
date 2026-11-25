// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiNotePreview.test.mjs
// These tests verify that MIDI note previews use isolated audio state and release their own oscillator and gain. They exercise replacement and cleanup without requiring a physical audio device.
import assert from 'node:assert/strict';
import { createMidiNotePreview } from './MidiNotePreview.mjs';

// Simulate the small Web Audio interface used by the note preview.
const oscillators = [], gains = [];
class FakeAudioContext {
  state = 'running'; currentTime = 0; destination = {};
  createGain() {
    const gain = { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, value: 0 },
      connect() {}, disconnect() { this.disconnected = true; } };
    gains.push(gain); return gain;
  }
  createOscillator() {
    const oscillator = { frequency: {}, connect(gain) { return gain; }, start() {}, stop() { this.stopped = true; } };
    oscillators.push(oscillator); return oscillator;
  }
}
globalThis.window = { AudioContext: FakeAudioContext };
const firstState = {}, secondState = {};
const first = createMidiNotePreview(firstState), second = createMidiNotePreview(secondState);
first.previewNoteEntry({ midi: 60 }); second.previewNoteEntry({ midi: 67 });
assert.notEqual(firstState.ctx, secondState.ctx);
assert.equal(oscillators.length, 2);
first.stopNotePreview();
assert.equal(gains[1].disconnected, true);
assert.notEqual(gains[3].disconnected, true);
second.stopNotePreview();
assert.equal(gains[3].disconnected, true);
