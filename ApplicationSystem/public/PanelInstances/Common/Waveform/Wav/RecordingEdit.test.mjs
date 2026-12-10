// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingEdit.test.mjs
// This module verifies bounded acquisition blocks, waveform overwrite semantics, rate conversion, and explicit channel and amplitude mapping.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampledSignalBuffer } from '../../../../DeviceManagement/SampledSignalBuffer.mjs';
import { applyRecording } from './RecordingEdit.mjs';
import { resampleRecording } from './RecordingResample.mjs';
import { createRecordingHistory } from './RecordingHistory.mjs';
import { decodeWav } from './DecodeWav.mjs';
import { channelPhysical } from '../Channel.mjs';
import { encodePcm16Wav } from '../../../../Speech/BrowserMicrophoneWavCapture.mjs';

test('blocks are copied, bounded, and reject gaps or malformed frames', () => {
  const buffer = createSampledSignalBuffer({ sampleRate: 4, channelIds: ['a', 'b'], unit: 'V', mode: 'finite', maxValues: 8 });
  const input = new Float32Array([1, 2]);
  buffer.append({ channels: [input, new Float32Array([3, 4])], startFrame: 0 });
  input[0] = 10;
  assert.throws(() => buffer.append({ channels: [input, input], startFrame: 3 }), /Discontinuous/);
  assert.throws(() => buffer.append({ channels: [input, input], startFrame: 2, droppedSamples: 1 }), /Discontinuous/);
  assert.throws(() => buffer.append({ channels: [new Float32Array([1, 2, 3]), new Float32Array([1, 2, 3])], startFrame: 2 }), /limit/);
  const result = buffer.finish();
  assert.deepEqual([...result.channels[0]], [1, 2]);
  assert.equal(result.mode, 'finite');
  assert.throws(() => buffer.finish(), /closed/);
});

test('overwrite preserves untouched samples and channels, extends without shifting, and append begins at the end', () => {
  const original = { sampleRate: 4, channels: [Float64Array.of(.1, .2, .3, .4), Float64Array.of(.5, .6, .7, .8)] };
  const signal = { sampleRate: 4, unit: 'normalized', channels: [Float64Array.of(-.2, -.3)] };
  const options = { startFrame: 1, mapping: [{ source: 0, destination: 1 }] };
  const edited = applyRecording(original, signal, options);
  assert.deepEqual([...edited.channels[0]], [...original.channels[0]]);
  assert.deepEqual([...edited.channels[1]], [.5, -.2, -.3, .8]);
  assert.deepEqual([...original.channels[1]], [.5, .6, .7, .8]);
  const extended = applyRecording(original, signal, { ...options, startFrame: 3 });
  assert.deepEqual([...extended.channels[1]], [.5, .6, .7, -.2, -.3]);
  assert.deepEqual([...extended.channels[0]], [.1, .2, .3, .4, 0]);
  const appended = applyRecording(original, signal, { ...options, mode: 'append' });
  assert.deepEqual([...appended.channels[1]], [.5, .6, .7, .8, -.2, -.3]);
});

test('rate conversion preserves duration and attenuates a tone above the new Nyquist frequency', () => {
  const input = Float64Array.from({ length: 4800 }, (_, i) => Math.sin(2 * Math.PI * 18000 * i / 48000));
  const output = resampleRecording(input, 48000, 16000);
  assert.equal(output.length, 1600);
  const rms = Math.sqrt(output.slice(100, -100).reduce((sum, x) => sum + x * x, 0) / 1400);
  assert.ok(rms < .01, `alias RMS ${rms}`);
  const constant = resampleRecording(new Float64Array(100).fill(.5), 48000, 16000);
  assert.ok([...constant].every(x => Math.abs(x - .5) < 1e-10));
});

test('resampling uses the same rounded frame count as edit validation at a half-frame boundary', () => {
  assert.equal(resampleRecording(new Float64Array(300), 1000, 1595).length, 479);
  assert.equal(resampleRecording(Float64Array.of(.1, .2), 1e308, 1e308).length, 2);
});

test('physical amplitudes require an explicit scale and clipping is rejected', () => {
  const destination = { sampleRate: 4, channels: [new Float32Array(2)] };
  const signal = { sampleRate: 4, unit: 'V', channels: [Float64Array.of(1, -2)] };
  const options = { startFrame: 0, mapping: [{ source: 0, destination: 0 }] };
  assert.throws(() => applyRecording(destination, signal, options), /units per full scale/);
  assert.throws(() => applyRecording(destination, signal, { ...options, unitsPerFullScale: 1 }), /clip/);
  assert.deepEqual([...applyRecording(destination, signal, { ...options, unitsPerFullScale: 4 }).channels[0]], [.25, -.5]);
});

test('decoded WAV samples can be edited and PCM16 encoded and decoded again', async () => {
  const original = await encodePcm16Wav(Float32Array.of(.25, .5, -.25, 0), 8000).arrayBuffer();
  const decoded = decodeWav(original);
  const channel = Float64Array.from({ length: 4 }, (_, i) => channelPhysical(decoded.channels[0], i));
  const edited = applyRecording({ sampleRate: 8000, channels: [channel] }, { sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(-.5)] }, { startFrame: 1, mapping: [{ source: 0, destination: 0 }] });
  const reopened = decodeWav(await encodePcm16Wav(edited.channels[0], 8000).arrayBuffer());
  assert.ok(Math.abs(channelPhysical(reopened.channels[0], 1) + .5) < 1 / 32768);
  assert.ok(Math.abs(channelPhysical(reopened.channels[0], 0) - channel[0]) <= 1 / 32768);
  assert.ok(Math.abs(channelPhysical(reopened.channels[0], 2) - channel[2]) <= 1 / 32768);
});

test('a recording is one undoable transaction and snapshots cannot mutate history', () => {
  const history = createRecordingHistory({ sampleRate: 4, channels: [Float64Array.of(.1, .2, .3)] });
  const recording = { sampleRate: 4, unit: 'normalized', channels: [Float64Array.of(.7, .8)] };
  history.commit(recording, { startFrame: 1, mapping: [{ source: 0, destination: 0 }] });
  history.snapshot().channels[0][0] = 99;
  assert.deepEqual([...history.snapshot().channels[0]], [.1, .7, .8]);
  assert.equal(history.undo(), true);
  assert.deepEqual([...history.snapshot().channels[0]], [.1, .2, .3]);
  assert.equal(history.redo(), true);
  assert.deepEqual([...history.snapshot().channels[0]], [.1, .7, .8]);
  history.dispose();
});
