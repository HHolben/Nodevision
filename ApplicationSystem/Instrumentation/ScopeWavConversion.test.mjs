// Nodevision/ApplicationSystem/Instrumentation/ScopeWavConversion.test.mjs
// These tests verify explicit scope conversion, PCM quantization, timing and anti-aliasing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngineeringWaveform } from './EngineeringWaveform.mjs';
import { convertScopeForWav } from './ScopeWavConversion.mjs';
import { encodeWav } from '../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createWavRecordingDocument } from '../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';

const wave = (values, channel = 'CH1', rate = 48000) => createEngineeringWaveform({ samples: Float64Array.from(values), interval: 1 / rate, origin: -0.01, channel, metadata: { multiplier: 0.02 } });
const options = { unitsPerFullScale: 5, destinationRate: 48000, rateMode: 'preserve' };

test('explicit voltage mapping preserves channel order, timing, boundaries and undoable PCM', () => {
  const converted = convertScopeForWav([wave([-5, -2.5, 0, 2.5, 5]), wave([5, 2.5, 0, -2.5, -5], 'CH2')], { ...options, synchronization: 'shared-acquisition' });
  assert.equal(converted.metadata.sourceTimeOrigin, -0.01);
  assert.equal(converted.metadata.synchronization, 'source-declared shared acquisition');
  assert.equal(converted.metadata.channels[1].channel, 'CH2');
  const doc = createWavRecordingDocument({ id: 'test', bytes: encodeWav({ channels: [new Float64Array(0), new Float64Array(0)], sampleRate: 48000 }), diskRevision: 'new' });
  doc.commit(converted.recording, { mode: 'append', mapping: [{ source: 0, destination: 0 }, { source: 1, destination: 1 }] });
  const view = new DataView(doc.snapshot());
  assert.deepEqual(Array.from({ length: 10 }, (_, i) => view.getInt16(44 + 2 * i, true)), [-32768, 32767, -16384, 16384, 0, 0, 16384, -16384, 32767, -32768]);
  assert.equal(doc.undo(), true); assert.equal(doc.format.frames, 0);
  assert.equal(doc.redo(), true); assert.equal(doc.format.frames, 5);
});

test('conversion rejects implicit rate changes, out-of-scale, malformed and unsynchronized captures', () => {
  assert.throws(() => convertScopeForWav([wave([0, 1], 'CH1', 24000)], options), /rates differ/);
  assert.throws(() => convertScopeForWav([wave([0, 5.1])], options), /exceeds/);
  assert.throws(() => convertScopeForWav([wave([0, 1]), wave([0], 'CH2')], options), /timing/);
  assert.throws(() => convertScopeForWav([wave([0, 1]), wave([0, 1], 'CH2')], options), /matching timing alone/);
  assert.throws(() => convertScopeForWav([wave([0, 1]), wave([0, 1], 'CH2')], { ...options, synchronization: 'unknown' }), /shared acquisition/);
  assert.throws(() => convertScopeForWav([{ ...wave([0]), samples: Float64Array.of(NaN) }], options), /finite/);
  assert.throws(() => convertScopeForWav([wave([0])], { ...options, unitsPerFullScale: 0 }), /positive/);
});

test('matching integer rate survives reciprocal floating-point rounding without resampling', () => {
  const config = { unitsPerFullScale: 5, destinationRate: 1002, rateMode: 'preserve' };
  const converted = convertScopeForWav([wave([-5, 0, 2.5], 'CH1', 1002)], config);
  assert.deepEqual([...converted.recording.channels[0]], [-1, 0, .5]);
  assert.equal(converted.metadata.resampling, 'none'); assert.equal(converted.metadata.destinationFrames, 3); assert.equal(converted.metadata.sourceSampleInterval, 1 / 1002); assert.equal(converted.metadata.synchronization, 'single channel');
  assert.throws(() => convertScopeForWav([wave([0, 1], 'CH1', 1002.000001)], config), /rates differ/);
});

test('unsupported rate ratios direct the user to the calibrated acquisition record', () => {
  assert.throws(() => convertScopeForWav([wave([0, 1], 'CH1', 1_000_000)], { ...options, destinationRate: 1000, rateMode: 'resample' }), /export the calibrated acquisition record/i);
});

test('manifest frame count matches actual resampling at an exact half-frame boundary', () => {
  const converted = convertScopeForWav([wave(Array(300).fill(1), 'CH1', 1000)], { unitsPerFullScale: 5, destinationRate: 1595, rateMode: 'resample' });
  assert.equal(converted.metadata.destinationFrames, 479); assert.equal(converted.recording.channels[0].length, 479);
});

test('explicit downsampling retains duration and suppresses a signal above the destination Nyquist frequency', () => {
  const rate = 48000, frames = 4800;
  const signal = frequency => wave(Array.from({ length: frames }, (_, i) => Math.sin(2 * Math.PI * frequency * i / rate)), 'CH1', rate);
  const config = { unitsPerFullScale: 2, destinationRate: 12000, rateMode: 'resample' };
  const pass = convertScopeForWav([signal(1000)], config), stop = convertScopeForWav([signal(10000)], config);
  const rms = values => Math.sqrt(values.slice(32, -32).reduce((sum, x) => sum + x * x, 0) / (values.length - 64));
  assert.equal(pass.recording.channels[0].length, 1200);
  assert.ok(rms(pass.recording.channels[0]) > 0.34);
  assert.ok(rms(stop.recording.channels[0]) < 0.01);
  assert.match(pass.metadata.resampling, /low-pass/);
});

test('resampling retains DC levels and phase ordering while refusing filter overshoot', () => {
  const config = { unitsPerFullScale: 5, destinationRate: 48000, rateMode: 'resample' };
  for (const level of [-2.5, 0, 2.5]) {
    const converted = convertScopeForWav([wave(Array(200).fill(level), 'CH1', 24000)], config);
    assert.equal(converted.recording.channels[0].length, 400);
    assert.ok(converted.recording.channels[0].every(value => Math.abs(value - level / 5) < 1e-12));
  }
  const first = Array.from({ length: 400 }, (_, i) => Math.sin(2 * Math.PI * i / 40));
  const shifted = first.map((_, i) => Math.cos(2 * Math.PI * i / 40));
  const channels = convertScopeForWav([wave(first, 'CH1', 24000), wave(shifted, 'CH2', 24000)], { ...config, synchronization: 'shared-acquisition' }).recording.channels;
  assert.ok(Math.abs(channels[0][200]) < .001 && Math.abs(channels[1][200] + .2) < .001);
  assert.throws(() => convertScopeForWav([wave(Array.from({ length: 100 }, (_, i) => i < 50 ? -1 : 1), 'CH1', 24000)], { ...config, unitsPerFullScale: 1 }), /clip/);
});
