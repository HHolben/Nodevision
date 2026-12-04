// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedRecording.test.mjs
// This module verifies deterministic simulated sampled-signal recordings through bounded capture, editing, history, and native WAV serialization.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampledSignalBuffer } from '../../../../DeviceManagement/SampledSignalBuffer.mjs';
import { encodeSampledSignal } from './EncodeSampledSignal.mjs';
import { encodeWav } from './EncodeWav.mjs';
import { decodeWav } from './DecodeWav.mjs';
import { channelRaw } from '../Channel.mjs';
import { createRecordingHistory } from './RecordingHistory.mjs';

function simulate({ rate, frames, signals }) {
  const capture = createSampledSignalBuffer({ sampleRate: rate, channelIds: signals.map((_, i) => `sim-${i}`), unit: 'normalized', mode: 'finite' });
  for (let start = 0; start < frames; start += 1024) {
    const count = Math.min(1024, frames - start);
    capture.append({ startFrame: start, channels: signals.map(signal => Float64Array.from({ length: count }, (_, i) => signal(start + i, rate))) });
  }
  return capture.finish();
}

test('simulated silence, sine, square, stereo, short and extended signals retain timing and channels', () => {
  const cases = [
    { rate: 8000, frames: 1, signals: [() => 0] },
    { rate: 44100, frames: 44100, signals: [(i, rate) => .5 * Math.sin(2 * Math.PI * 440 * i / rate)] },
    { rate: 48000, frames: 96000, signals: [i => i % 20 < 10 ? .5 : -.5, i => i % 32 < 16 ? -.25 : .25] }
  ];
  for (const item of cases) {
    const signal = simulate(item), wav = decodeWav(encodeSampledSignal(signal));
    assert.equal(wav.metadata.sampleRate, item.rate); assert.equal(wav.metadata.frameCount, item.frames);
    assert.equal(wav.channels.length, item.signals.length); assert.equal(wav.metadata.frameCount / wav.metadata.sampleRate, item.frames / item.rate);
    for (let c = 0; c < item.signals.length; c++) for (const i of [0, Math.floor(item.frames / 2), item.frames - 1]) {
      const actual = channelRaw(wav.channels[c], i) / 32768;
      assert.ok(Math.abs(actual - item.signals[c](i, item.rate)) <= 1 / 32768);
    }
  }
});

test('simulated recordings overwrite and append as separate undoable transactions before encoding', () => {
  const history = createRecordingHistory({ sampleRate: 8000, channels: [Float64Array.of(.1, .2, .3, .4), Float64Array.of(.4, .3, .2, .1)] });
  const signal = simulate({ rate: 8000, frames: 2, signals: [i => i ? -.5 : .5] });
  history.commit(signal, { startFrame: 1, mapping: [{ source: 0, destination: 1 }] });
  const overwrite = history.snapshot();
  assert.deepEqual([...overwrite.channels[1]], [.4, .5, -.5, .1]);
  assert.equal(history.undo(), true); assert.deepEqual([...history.snapshot().channels[1]], [.4, .3, .2, .1]);
  assert.equal(history.redo(), true);
  history.commit(signal, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
  const edited = history.snapshot(), wav = decodeWav(encodeWav(edited));
  assert.equal(wav.metadata.frameCount, 6); assert.equal(channelRaw(wav.channels[0], 4), 16384);
  assert.equal(channelRaw(wav.channels[1], 2), -16384); assert.equal(channelRaw(wav.channels[1], 5), 0);
  assert.equal(history.undo(), true); assert.deepEqual([...history.snapshot().channels[1]], [...overwrite.channels[1]]);
  assert.equal(history.redo(), true); assert.equal(history.snapshot().channels[0].length, 6);
  history.dispose();
});

test('physical measurements require an explicit scale; inconsistent signal metadata is rejected', () => {
  const capture = createSampledSignalBuffer({ sampleRate: 2, channelIds: ['voltage'], unit: 'V', mode: 'finite' });
  capture.append({ startFrame: 0, channels: [Float32Array.of(2, -4)] });
  const signal = capture.finish();
  assert.throws(() => encodeSampledSignal(signal), /units per full scale/);
  const doc = decodeWav(encodeSampledSignal(signal, { unitsPerFullScale: 4 }));
  assert.equal(channelRaw(doc.channels[0], 0), 16384); assert.equal(channelRaw(doc.channels[0], 1), -32768);
  assert.throws(() => encodeSampledSignal({ ...signal, frames: 3 }, { unitsPerFullScale: 4 }), /frame count/);
});
