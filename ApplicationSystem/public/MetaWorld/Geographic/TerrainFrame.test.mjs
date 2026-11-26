// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/TerrainFrame.test.mjs
// This test verifies legacy geographic terrain frames, scale and orientation without changing saved recipes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrainFrame } from './TerrainFrame.mjs';

for (const version of [1, 2]) {
  test(`recipe version ${version} retains projected and local coordinate semantics`, () => {
    const recipe = {version, projection: 'EPSG:32634', origin: [500000, 4000000], horizontalScale: 2, verticalExaggeration: .5, verticalOffset: 10};
    const frame = createTerrainFrame(recipe);
    assert.deepEqual(frame.projectedToWorld([500002, 4000003, 100]), [4, 60, -6]);
    assert.deepEqual(frame.worldToProjected([4, 60, -6]), [500002, 4000003, 100]);
    assert.equal(frame.verticalDatum, 'unknown');
  });
}
test('does not infer unsupported projection or invalid scale', () => {
  assert.throws(() => createTerrainFrame({version: 2, projection: 'EPSG:26917', origin: [0, 0], horizontalScale: 1, verticalExaggeration: 1, verticalOffset: 0}), /Invalid/);
  assert.throws(() => createTerrainFrame({version: 2, projection: 'EPSG:32634', origin: [0, 0], horizontalScale: 0, verticalExaggeration: 1, verticalOffset: 0}), /Invalid/);
});


test('rejects overflow from world scale', () => {
  const frame = createTerrainFrame({version: 2, projection: 'EPSG:32634', origin: [0, 0], horizontalScale: 10, verticalExaggeration: 1, verticalOffset: 0});
  assert.throws(() => frame.projectedToWorld([Number.MAX_VALUE, 0, 0]), /numeric limits/);
});


test('exposes source vertical metadata without claiming a datum transformation', () => {
  const recipe = {version: 2, projection: 'EPSG:32634', origin: [0, 0], horizontalScale: 1, verticalExaggeration: 1, verticalOffset: 0,
    elevation: {verticalUnits: 'meters', verticalCrsCode: 5703}};
  const frame = createTerrainFrame(recipe);
  assert.equal(frame.sourceVerticalCrsCode, 5703);
  assert.equal(frame.sourceVerticalUnits, 'meters');
  assert.equal(frame.verticalDatum, 'unknown');
});
