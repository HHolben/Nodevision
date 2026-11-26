// Nodevision/ApplicationSystem/public/PointCloud/PointFilter.test.mjs
// This test verifies non-destructive classification subsets, aligned attributes and full-width source identities.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPointsByClassification } from './PointFilter.mjs';

test('preserves original samples and attributes while filtering classifications', () => {
  const source = {count: 3, coordinates: Float64Array.from([1,2,3,4,5,6,7,8,9]), intensity: Uint16Array.from([11,22,33]), classification: Uint8Array.from([2,5,2]), sourceIndices: Float64Array.from([4,4294967297,9]), rgb: Uint16Array.from([1,2,3,4,5,6,7,8,9])};
  const subset = filterPointsByClassification(source, 2);
  assert.equal(subset.count, 2);
  assert.deepEqual([...subset.coordinates], [1,2,3,7,8,9]);
  assert.deepEqual([...subset.sourceIndices], [4,9]);
  assert.deepEqual([...subset.intensity], [11,33]);
  assert.deepEqual([...subset.rgb], [1,2,3,7,8,9]);
  assert.deepEqual([...source.classification], [2,5,2]);
  assert.throws(() => filterPointsByClassification(source, 7), /No sampled/);
  assert.throws(() => filterPointsByClassification({...source, classification: null}, 2), /unavailable/);
});

test('selects an inclusive source-coordinate bounding box without changing the source', async () => {
  const {filterPointsByBounds} = await import('./PointFilter.mjs');
  const source = {count: 4, coordinates: Float64Array.from([-2,0,1,-1,0,1,0,0,1,1,2,3]), sourceIndices: Float64Array.from([4,8,12,16])};
  const result = filterPointsByBounds(source, [-1,0,1,0,0,1]);
  assert.deepEqual([...result.sourceIndices], [8,12]);
  assert.deepEqual([...result.coordinates], [-1,0,1,0,0,1]);
  assert.throws(() => filterPointsByBounds(source, [2,0,0,1,1,1]), /bounds/);
  assert.throws(() => filterPointsByBounds(source, [100,0,0,101,1,1]), /No sampled/);
});
