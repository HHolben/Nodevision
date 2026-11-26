// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/PointOverlayData.test.mjs
// This test verifies explicit LAS-to-terrain horizontal mapping, bounded samples and CRS mismatch rejection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';
import { mapPointSample } from './PointOverlayData.mjs';

const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});

test('maps explicitly declared projected XY into terrain-local east and south', () => {
  const points = {count:2,coordinates:Float64Array.from([410000,4011000,125,410010,4010990,130])};
  assert.deepEqual(Array.from(mapPointSample(points, frame, 'EPSG:26917').positions), [0,0,10,10]);
  assert.throws(() => mapPointSample(points, frame, 'EPSG:32634'), /exactly matching/);
  assert.throws(() => mapPointSample(points, null, 'EPSG:26917'), /no geographic/);
});

test('limits the map display and preserves both ends of the loaded sample', () => {
  const count = 100000, coordinates = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) { coordinates[i * 3] = 410000 + i; coordinates[i * 3 + 1] = 4011000; }
  const result = mapPointSample({count,coordinates}, frame, 'EPSG:26917');
  assert.equal(result.count, 10000);
  assert.equal(result.positions[0], 0);
  assert.equal(result.positions.at(-2), count - 1);
});
