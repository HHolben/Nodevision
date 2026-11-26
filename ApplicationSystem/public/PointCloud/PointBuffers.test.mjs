// Nodevision/ApplicationSystem/public/PointCloud/PointBuffers.test.mjs
// This test verifies precision-preserving local point buffers, geographic axis orientation and supported color modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPointBuffers } from './PointBuffers.mjs';

const points = {count: 2, coordinates: Float64Array.from([500000, 4000000, 100, 500002, 4000004, 106]), intensity: Uint16Array.from([0, 100]), classification: Uint8Array.from([2, 5]), rgb: Uint16Array.from([65535, 0, 0, 0, 65535, 0])};
test('rebases large coordinates before float conversion and maps north and height', () => {
  const result = createPointBuffers(points);
  assert.deepEqual(result.origin, [500001, 4000002, 103]);
  assert.deepEqual([...result.positions], [-1, -3, 2, 1, 3, -2]);
  assert.deepEqual([...createPointBuffers(points, 'rgb').colors], [1, 0, 0, 0, 1, 0]);
  assert.deepEqual([...createPointBuffers(points, 'intensity').colors], [0, 0, 0, 1, 1, 1]);
  assert.notDeepEqual([...createPointBuffers(points, 'classification').colors].slice(0, 3), [...createPointBuffers(points, 'classification').colors].slice(3));
});
test('rejects unavailable colors and empty input', () => {
  assert.throws(() => createPointBuffers({...points, rgb: null}, 'rgb'), /unavailable/);
  assert.throws(() => createPointBuffers({...points, count: 0}), /No valid points/);
});

test('local translation preserves measured differences for local, projected and negative coordinates', () => {
  for (const coordinates of [
    [0, 0, 0, 0.125, -0.25, 0.5],
    [630000.125, 4020000.25, -300.5, 630000.375, 4020001.25, -299.5],
    [-900000, -4100000, 12000, -899999, -4100002, 12000.25],
  ]) {
    const result = createPointBuffers({...points, coordinates: Float64Array.from(coordinates)});
    for (let i = 0; i < 2; i++) {
      const restored = [result.origin[0] + result.positions[i * 3], result.origin[1] - result.positions[i * 3 + 2], result.origin[2] + result.positions[i * 3 + 1]];
      for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(restored[axis] - coordinates[i * 3 + axis]) < 1e-5);
    }
  }
});
