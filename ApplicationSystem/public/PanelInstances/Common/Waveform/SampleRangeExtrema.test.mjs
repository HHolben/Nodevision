// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/SampleRangeExtrema.test.mjs
// This test verifies exact private-sample range extrema, invalid bounds, and nonfinite values encountered through a transferred source.
import assert from 'node:assert/strict';
import { createSamples, sampleRangeExtrema } from './Samples.mjs';
import { channelRaw, createChannel } from './Channel.mjs';
import { reduceWaveform } from './Reduction.mjs';
import { physicalRange } from './Calibration.mjs';

const values = new Float64Array([7, -3, 2, 9, -1, 8, 0]);
const samples = createSamples(values);
assert.deepEqual(sampleRangeExtrema(samples, 1, 5), { min: -3, max: 9 });
assert.throws(() => sampleRangeExtrema(samples, 2, 2), RangeError);
assert.throws(() => sampleRangeExtrema(samples, -1, 2), RangeError);
assert.throws(() => sampleRangeExtrema({}, 0, 1), TypeError);

const channel = createChannel({ id: 'test', samples: values, timing: { rate: 1 }, calibration: { multiplier: -2 } });
const result = reduceWaveform(channel, { range: { start: 1, end: 7 }, buckets: 4 });
assert.deepEqual([...result.starts], [1, 2, 4, 5]);
assert.deepEqual([...result.ends], [2, 4, 5, 7]);
assert.deepEqual([...result.minimum], [6, -18, 2, -16]);
assert.deepEqual([...result.maximum], [6, -4, 2, 0]);

const transferred = new Float32Array([1, 2]);
const transferableSamples = createSamples(transferred, { ownership: 'transfer' });
transferred[1] = NaN;
assert.throws(() => sampleRangeExtrema(transferableSamples, 0, 2), /not finite/);

// Compare each bucket against independent point-by-point reads over varied boundaries.
for (const buckets of [1, 2, 3, 6, 20]) {
  const reduced = reduceWaveform(channel, { range: { start: 1, end: 7 }, buckets });
  for (let bucket = 0; bucket < reduced.count; bucket++) {
    const raw = [];
    for (let index = reduced.starts[bucket]; index < reduced.ends[bucket]; index++) raw.push(channelRaw(channel, index));
    const expected = physicalRange(channel.calibration, Math.min(...raw), Math.max(...raw));
    assert.equal(reduced.minimum[bucket], expected.min);
    assert.equal(reduced.maximum[bucket], expected.max);
  }
}

// All supported storage types must preserve exact bucket boundaries and values.
for (const Type of [Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array]) {
  const typed = new Type([2, 7, 3, 9, 1, 6, 4]);
  const source = createChannel({ id: Type.name, samples: typed, timing: { rate: 1 } });
  for (const buckets of [1, 3, 12]) {
    const reduced = reduceWaveform(source, { range: { start: 1, end: 6 }, buckets });
    for (let bucket = 0; bucket < reduced.count; bucket++) {
      const expected = Array.from(typed.slice(reduced.starts[bucket], reduced.ends[bucket]));
      assert.equal(reduced.minimum[bucket], Math.min(...expected), Type.name);
      assert.equal(reduced.maximum[bucket], Math.max(...expected), Type.name);
    }
  }
}
