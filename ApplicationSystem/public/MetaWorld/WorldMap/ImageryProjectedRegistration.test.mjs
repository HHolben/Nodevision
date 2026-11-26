// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryProjectedRegistration.test.mjs
// This test checks explicitly matching projected image extents against the shared terrain coordinate frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';
import { projectedImageControlPoints } from './ImageryProjectedRegistration.mjs';

const frame = createTerrainFrame({version:3, projection:'EPSG:26917', geographicCrs:'EPSG:4269', origin:[410000,4011000], horizontalScale:1, verticalExaggeration:1, verticalOffset:0});

test('maps north-up projected outer bounds to terrain-local image control points', () => {
  const points = projectedImageControlPoints(frame, 'EPSG:26917', [410000,4010900,410200,4011000], 200, 100);
  assert.deepEqual(points.map(point => point.target), [[0,0],[200,0],[0,100],[200,100]]);
});

test('rejects missing or incompatible frames and invalid extents', () => {
  assert.throws(() => projectedImageControlPoints(null, 'EPSG:26917', [0,0,1,1], 100, 100), /no geographic/);
  assert.throws(() => projectedImageControlPoints(frame, 'EPSG:32634', [0,0,1,1], 100, 100), /must explicitly match/);
  assert.throws(() => projectedImageControlPoints(frame, 'EPSG:26917', [1,0,0,1], 100, 100), /finite west/);
});
