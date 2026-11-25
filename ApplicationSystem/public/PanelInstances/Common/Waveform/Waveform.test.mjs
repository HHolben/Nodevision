// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Waveform.test.mjs
// This module tests waveform data ownership, relative timing, calibration, provenance, validation, and complete renderer-independent min-max reduction.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createChannel, channelRaw, channelPhysical, deriveChannel } from "./Channel.mjs";
import { createDocument } from "./Document.mjs";
import { copySamples } from "./Samples.mjs";
import { createTiming, timeAt, fractionalIndex, nearestIndex, firstAtOrAfter, lastAtOrBefore, timingExtent } from "./Timing.mjs";
import { sampleRange, timeRange } from "./Ranges.mjs";
import { createCalibration, physicalRange } from "./Calibration.mjs";
import { reduceWaveform } from "./Reduction.mjs";

// Build channels with explicit sample ownership and timing for numerical tests.
const channel = (samples, options = {}) => createChannel({ id: "ch", samples, timing: { rate: 48000 }, ...options });
const close = (a, b, tolerance = 1e-12) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

test("audio and independently timed measurement documents", () => {
  const mono = channel(new Float32Array([-1, 0, 1]), { timing: { rate: 44100 } });
  const right = channel(new Float32Array([0.5]), { id: "right", timing: { rate: 48000, origin: -0.1 } });
  const stereo = createDocument({ id: "audio", channels: [mono, right], metadata: { codec: "audio" } });
  assert.equal(stereo.channels.length, 2); assert.equal(channelPhysical(mono, 2), 1);
  const four = Array.from({ length: 4 }, (_, i) => channel(new Int16Array([i]), { id: `ch${i}`, timing: { interval: 2e-9, origin: -i * 1e-6 }, metadata: { index: i } }));
  const doc = createDocument({ id: "scope", channels: four, provenance: { instrument: { model: "DPO2004B" } } });
  assert.equal(doc.channels[3].metadata.index, 3); assert.equal(doc.channels[3].timing.origin, -3e-6);
  assert.equal(doc.provenance.instrument.model, "DPO2004B");
});

test("sample ownership, calibration and derived provenance", () => {
  const raw = new Int16Array([-10, 0, 20]);
  const source = channel(raw, { calibration: { rawOffset: 2, multiplier: 0.5, physicalOffset: 4, unit: "V" }, provenance: { sourceType: "acquisition" } });
  raw[0] = 99; assert.equal(channelRaw(source, 0), -10); assert.equal(channelPhysical(source, 2), 13);
  assert.deepEqual(physicalRange(createCalibration({ multiplier: -2, unit: "A" }), -2, 4), { min: -8, max: 4 });
  const copy = copySamples(source.samples); copy[1] = 100; assert.equal(channelRaw(source, 1), 0);
  const derived = deriveChannel("doc", source, { id: "derived", transformation: "copy" });
  assert.equal(derived.provenance.sourceChannelId, "ch"); assert.equal(derived.provenance.transformation, "copy");
  assert.deepEqual([...copySamples(derived.samples)], [-10, 0, 20]);
  const supplied = new Uint16Array([1, 2]); const transferred = channel(supplied, { ownership: "transfer" });
  supplied[0] = 3; assert.equal(channelRaw(transferred, 0), 3);
  assert.equal(channelPhysical(channel(new Float64Array([-5.5, 7.2])), 0), -5.5);
});

test("uniform timing and half-open intervals", () => {
  for (const rate of [44100, 48000, 500e6, 1e9]) {
    const t = createTiming({ rate, origin: -20e-6, trigger: 0 });
    close(t.rate, rate, 1e-6); close(fractionalIndex(t, timeAt(t, 20)), 20, 1e-7);
    for (let i = 0; i < 100000; i += 137) { const at = timeAt(t, i); assert.equal(firstAtOrAfter(t, 100000, at), i); assert.equal(lastAtOrBefore(t, 100000, at), i); }
  }
  const t = createTiming({ interval: 2e-9, origin: -1e-6 });
  const extent = timingExtent(t, 100000); close(extent.duration, 200e-6); close(extent.span, 199998e-9);
  assert.equal(nearestIndex(t, 100000, -1e-6), 0); assert.equal(firstAtOrAfter(t, 100000, -2e-6), 0);
  assert.equal(lastAtOrBefore(t, 100000, -2e-6), null); assert.equal(firstAtOrAfter(t, 0, 0), null);
  const simple = createTiming({ interval: 1, origin: -2 });
  assert.deepEqual(timeRange(simple, 5, -1, 2), { start: 1, end: 4 });
  assert.deepEqual(timeRange(simple, 5, 10, 11), { start: 5, end: 5 });
  assert.deepEqual(timingExtent(simple, 0), { first: null, last: null, span: 0, duration: 0 });
});

test("reduction includes boundary spikes, visible ranges and high zoom", () => {
  const values = new Int16Array([9, 0, 0, -7, 8, 0, 0, 0, 0, 11, 12]);
  const c = channel(values); const result = reduceWaveform(c, { buckets: 4 });
  assert.deepEqual([...result.starts], [0, 2, 5, 8]); assert.deepEqual([...result.ends], [2, 5, 8, 11]);
  assert.deepEqual([...result.minimum], [0, -7, 0, 0]); assert.deepEqual([...result.maximum], [9, 8, 0, 12]);
  const sub = reduceWaveform(c, { range: { start: 3, end: 5 }, buckets: 10 });
  assert.deepEqual([...sub.minimum], [-7, 8]); assert.equal(sub.count, 2);
  assert.equal(reduceWaveform(c, { range: { start: 2, end: 2 }, buckets: 2 }).count, 0);
  assert.equal(reduceWaveform(channel(new Uint8Array([])), { buckets: 5 }).count, 0);
  assert.deepEqual([...copySamples(c.samples)], [...values]);
  const negative = channel(new Int8Array([-4, 4]), { calibration: { multiplier: -2 } });
  assert.deepEqual([...reduceWaveform(negative, { buckets: 1 }).maximum], [8]);
  const constant = reduceWaveform(channel(new Float32Array([3, 3, 3])), { buckets: 2 });
  assert.deepEqual([...constant.minimum], [3, 3]);
});

test("invalid data and bounds fail explicitly", () => {
  assert.throws(() => channel([1])); assert.throws(() => channel(new Float32Array([NaN])));
  assert.throws(() => channel(new Float64Array([Infinity]))); assert.throws(() => channel(new BigInt64Array(1)));
  for (const rate of [0, -1, Infinity]) assert.throws(() => createTiming({ rate }));
  for (const interval of [0, -1, NaN]) assert.throws(() => createTiming({ interval }));
  assert.throws(() => createCalibration({ multiplier: Infinity }));
  assert.throws(() => channel(new Int8Array(1), { id: " " }));
  const c = channel(new Int8Array(1)); assert.throws(() => channelRaw(c, 1));
  assert.throws(() => createDocument({ id: "d", channels: [c, c] }));
  assert.throws(() => createDocument({ id: "d", channels: [] }));
  assert.throws(() => sampleRange(3, 2, 1)); assert.throws(() => timeRange(c.timing, 1, 2, 1));
  assert.throws(() => reduceWaveform(c, { buckets: 0 })); assert.throws(() => reduceWaveform(c, { buckets: 1, range: { start: -1, end: 1 } }));
});

test("large acquisition reduction retains isolated transients", () => {
  const samples = new Int16Array(1_000_000); samples[0] = 300; samples[999999] = -500;
  const c = channel(samples, { timing: { rate: 500e6, origin: -0.0001 } });
  const reduced = reduceWaveform(c, { buckets: 1000 });
  assert.equal(reduced.maximum[0], 300); assert.equal(reduced.minimum[999], -500);
});

test("scope fixture, time reduction and metadata snapshots", () => {
  const original = new Uint16Array(100000); original[99999] = 4095;
  const metadata = { settings: { coupling: "DC" } };
  const c = channel(original, { timing: { rate: 500e6, origin: -0.0001, trigger: 0 }, calibration: { rawOffset: 2048, multiplier: 0.01, unit: "V" }, metadata });
  metadata.settings.coupling = "AC"; assert.equal(c.metadata.settings.coupling, "DC");
  close(timingExtent(c.timing, c.count).duration, 0.0002);
  const result = reduceWaveform(c, { time: { start: timeAt(c.timing, 99999), end: timeAt(c.timing, 100000) }, buckets: 10 });
  assert.equal(result.count, 1); close(result.maximum[0], 20.47);
  assert.equal(channelRaw(c, 99999), 4095); assert.equal(original[99999], 4095);
});
