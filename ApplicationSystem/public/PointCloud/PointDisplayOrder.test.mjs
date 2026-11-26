// Nodevision/ApplicationSystem/public/PointCloud/PointDisplayOrder.test.mjs
// This test verifies that display density changes retain broad index coverage and preserve each point's source identity and attributes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { orderPointsForDensity } from './PointDisplayOrder.mjs';

test('orders all sampled points without duplicates and spreads early points across the sequence', () => {
  for (const count of [3, 10, 1000, 100000]) {
    const points = {count, coordinates: new Float64Array(count * 3), intensity: new Uint16Array(count), sourceIndices: new Uint32Array(count)};
    for (let i = 0; i < count; i++) { points.coordinates[i * 3] = i; points.sourceIndices[i] = i * 4; }
    const ordered = orderPointsForDensity(points);
    assert.equal(new Set(ordered.sourceIndices).size, count);
    assert.equal(ordered.sourceIndices[0], 0);
    assert.equal(ordered.sourceIndices[1], (count - 1) * 4);
    for (let i = 0; i < count; i++) assert.equal(ordered.coordinates[i * 3] * 4, ordered.sourceIndices[i]);
    assert.equal(points.sourceIndices[1], 4);
  }
});

test('preserves source indices beyond unsigned 32-bit range', () => {
  const indices = Float64Array.from([4294967296, 4294967297, 4294967298]);
  const ordered = orderPointsForDensity({count: 3, coordinates: new Float64Array(9), sourceIndices: indices});
  assert.deepEqual([...ordered.sourceIndices].sort((a, b) => a - b), [...indices]);
});
