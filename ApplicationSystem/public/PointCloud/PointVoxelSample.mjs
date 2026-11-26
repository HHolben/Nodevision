// Nodevision/ApplicationSystem/public/PointCloud/PointVoxelSample.mjs
// This module selects one original measurement per occupied voxel from a bounded point sample without modifying the source arrays.

import { subsetPointIndices } from './PointFilter.mjs';

export function downsamplePointVoxels(points, size) {
  if (!Number.isFinite(size) || size <= 0) throw Error('Voxel size must be a finite positive number in source units.');
  if (!Number.isInteger(points.count) || points.count < 1 || points.count > 100000 || points.coordinates.length !== points.count * 3) throw Error('Invalid bounded point sample.');
  const origin = [Infinity, Infinity, Infinity];
  for (let i = 0; i < points.count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = points.coordinates[i * 3 + axis];
      if (!Number.isFinite(value)) throw Error('Point coordinates must be finite.');
      origin[axis] = Math.min(origin[axis], value);
    }
  }
  const indices = new Uint32Array(points.count), occupied = new Set();
  let count = 0;
  for (let i = 0; i < points.count; i++) {
    const x = Math.floor((points.coordinates[i * 3] - origin[0]) / size);
    const y = Math.floor((points.coordinates[i * 3 + 1] - origin[1]) / size);
    const z = Math.floor((points.coordinates[i * 3 + 2] - origin[2]) / size);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !Number.isSafeInteger(z)) throw Error('Voxel size is too small for the selected coordinate extent.');
    const key = `${x},${y},${z}`;
    if (occupied.has(key)) continue;
    occupied.add(key);
    indices[count++] = i;
  }
  return subsetPointIndices(points, indices.subarray(0, count));
}
