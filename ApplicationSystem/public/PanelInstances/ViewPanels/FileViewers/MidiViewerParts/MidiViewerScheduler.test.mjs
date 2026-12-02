// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerScheduler.test.mjs
// These tests verify that viewer playback schedules later notes and click events incrementally without limiting composition duration and releases audio nodes on completion or cancellation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createViewerScheduler } from './MidiViewerScheduler.mjs';
import { installPlaybackTools } from './MidiViewerPlayback.mjs';

function audioFixture() {
  const voices = [];
  const audio = { currentTime: 0, destination: {}, createOscillator() {
    const osc = { frequency: {}, connect(gain) { this.gain = gain; return gain; }, start(time) { this.started = time; }, stop(time) { this.stopped = time; }, disconnect() { this.disconnected = true; } };
    voices.push(osc); return osc;
  }, createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, connect() { return this; }, disconnect() { this.disconnected = true; } }; } };
  return { audio, voices };
}

test('rolling playback reaches notes beyond the former count and ten-minute limits', () => {
  const { audio, voices } = audioFixture();
  const notes = Array.from({ length: 12001 }, (_, i) => ({ startTick: i * 480, durationTicks: 240, midi: 60 }));
  const scheduler = createViewerScheduler(audio, notes, 480, 120, false, 0);
  assert.ok(scheduler.duration > 600);
  scheduler.pump();
  assert.equal(voices.length, 2);
  audio.currentTime = 6000; scheduler.pump();
  assert.equal(voices.at(-1).started, 6000);
  assert.ok(voices.length < 10, 'past notes do not allocate audio nodes');
  voices.at(-1).onended();
  assert.equal(voices.at(-1).disconnected, true);
  scheduler.stop();
  assert.equal(voices[0].disconnected, true);
});

test('click track is scheduled across the complete duration and stops cleanly', () => {
  const { audio, voices } = audioFixture();
  const scheduler = createViewerScheduler(audio, [{ startTick: 480 * 1201, durationTicks: 480, midi: 69 }], 480, 120, true, 0);
  scheduler.pump();
  assert.equal(voices[0].frequency.value, 900);
  audio.currentTime = 600.5; scheduler.pump();
  assert.ok(voices.some(voice => voice.started === 600.5 && voice.frequency.value === 440));
  scheduler.stop();
  const count = voices.length; scheduler.pump(); assert.equal(voices.length, count);
});

test('production viewer lifecycle pumps and releases its long-score scheduler', () => {
  const previous = { window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  const { audio, voices } = audioFixture(); let pump, cleared = false;
  audio.state = 'running'; audio.resume = async () => {}; audio.close = async () => { audio.state = 'closed'; };
  globalThis.window = { AudioContext: function () { return audio; }, NodevisionState: {} };
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  globalThis.setInterval = fn => { pump = fn; return 1; }; globalThis.clearInterval = () => { cleared = true; };
  try {
    const notes = Array.from({ length: 12001 }, (_, i) => ({ startTick: i * 480, durationTicks: 240, midi: 60, track: 0 }));
    const owner = installPlaybackTools({ getSelectedTrack: () => 'all', getTempo: () => 120, onSelectionChanged() {} }, { notes, division: 480 }, {});
    owner.activate(); window.NodevisionMIDITools.play();
    assert.equal(window.NodevisionMIDITools.status().playing, true);
    audio.currentTime = 6000.02; pump(); assert.ok(voices.some(voice => voice.started >= 6000));
    audio.currentTime = 6002; pump();
    assert.equal(window.NodevisionMIDITools.status().playing, false);
    owner.destroy(); assert.equal(cleared, true); assert.equal(audio.state, 'closed');
    assert.equal(window.NodevisionMIDITools, undefined);
  } finally { Object.assign(globalThis, previous); }
});
