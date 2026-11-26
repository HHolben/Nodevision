// Nodevision/ApplicationSystem/public/PointCloud/PointVoxelSample.test.mjs
// This test checks bounded deterministic voxel representatives, precision, attribute identities and source preservation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { downsamplePointVoxels } from './PointVoxelSample.mjs';

const source = () => ({count:4, coordinates:Float64Array.from([400000,4000000,2,400000.2,4000000.1,2,400001.1,4000000,2,400001.1,4000001.1,2]), sourceIndices:Float64Array.from([2,10,20,30]), classification:Uint8Array.from([1,2,3,4]), intensity:null, returns:null, returnCounts:null, rgb:null});

test('retains the first actual measurement in each voxel, including source identity', () => {
  const points = source(), before = points.coordinates.slice();
  const result = downsamplePointVoxels(points, 1);
  assert.equal(result.count, 3);
  assert.deepEqual(Array.from(result.sourceIndices), [2,20,30]);
  assert.deepEqual(Array.from(result.classification), [1,3,4]);
  assert.deepEqual(points.coordinates, before);
});

test('rejects invalid size and unsafe voxel coordinates', () => {
  for (const size of [0,-1,NaN,Infinity,1e-20]) assert.throws(() => downsamplePointVoxels(source(), size));
});
