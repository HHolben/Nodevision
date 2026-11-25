// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformTransform.test.mjs
// This module verifies calibrated non-destructive waveform transformation mathematics, time coordinates, precision checks, and independent layer state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChannel, channelRaw } from '../Channel.mjs';
import { createDocument } from '../Document.mjs';
import { createWaveformLayers } from './WaveformLayers.mjs';
import { createTransformedSignal, validateTransform, transformedExtrema } from './WaveformTransform.mjs';
const close = (a, b, e = 1e-15) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
const channel = createChannel({ id: 'voltage', samples: new Int16Array([-10, 0, 20]), timing: { interval: 2e-9, origin: -10e-9 }, calibration: { rawOffset: 2, multiplier: .5, physicalOffset: 4, unit: 'V' } });
const doc = createDocument({ id: 'd', channels: [channel], provenance: { source: 'scope' } });
test('calibration precedes gain and offset; display offset excluded', () => {
  const signal = createTransformedSignal(channel, { documentId: 'd', channelId: 'voltage' }, { amplitudeScale: -2, signalOffset: 3, displayOffset: 100 });
  assert.equal(signal.sample(0), 7); assert.equal(signal.sample(2), -23); assert.deepEqual(signal.extrema(), { min: -23, max: 7 });
  assert.deepEqual(transformedExtrema({ amplitudeScale: -1, signalOffset: 1 }, -5, 10), { min: -9, max: 6 });
  const zero = createTransformedSignal(channel, {}, { amplitudeScale: 0, signalOffset: 8 }); assert.equal(zero.sample(2), 8); assert.deepEqual(zero.extrema(), { min: 8, max: 8 });
  assert.equal(channelRaw(channel, 0), -10); assert.equal(channel.calibration.unit, 'V');
});
test('uniform transformed time uses original origin and half-open range', () => {
  const signal = createTransformedSignal(channel, {}, { timeScale: 2, timeShift: -4e-9 });
  close(signal.origin, -14e-9); close(signal.interval, 4e-9); close(signal.rate, 250e6, 1e-6); close(signal.duration, 12e-9);
  close(signal.sampleTime(2), -6e-9); close(signal.end, -2e-9); close(signal.toSourceTime(signal.toLayerTime(-8e-9)), -8e-9);
  assert.deepEqual(signal.sourceRange(signal.sampleTime(1), signal.end), { start: 1, end: 3 }); assert.throws(() => signal.sampleTime(3));
  const compressed = createTransformedSignal(channel, {}, { timeScale: .5, timeShift: 5e-9 }); close(compressed.interval, 1e-9); close(compressed.origin, -5e-9);
});
test('validation is atomic, duplicates are independent and original data is intact', () => {
  const layers = createWaveformLayers(doc), first = layers.selected(); layers.transform(first, { amplitudeScale: 2, timeShift: 1e-9 });
  const duplicate = layers.duplicate(first); layers.transform(duplicate, { amplitudeScale: -1 }); assert.equal(layers.list()[0].transform.amplitudeScale, 2);
  for (const bad of [{ timeScale: 0 }, { timeScale: -1 }, { timeScale: Infinity }, { timeShift: NaN }, { amplitudeScale: 1e308 }, { timeShift: 1e30 }, { signalOffset: '2' }, { surprise: 1 }]) assert.throws(() => layers.transform(first, bad));
  assert.equal(layers.list()[0].transform.amplitudeScale, 2); layers.rename(first, 'A'); layers.visibility(first, false); assert.equal(layers.list()[0].transform.timeShift, 1e-9);
  layers.resetTransform(first); assert.equal(layers.list()[0].transform.amplitudeScale, 1); assert.equal(layers.list()[1].transform.amplitudeScale, -1);
  assert.equal(channelRaw(channel, 2), 20); assert.equal(doc.provenance.source, 'scope'); assert.throws(() => validateTransform(channel, { timeScale: Number.MIN_VALUE }));
});
