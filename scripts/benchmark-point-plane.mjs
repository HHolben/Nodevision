// Nodevision/scripts/benchmark-point-plane.mjs
// Measure bounded sampled-point region selection and orthogonal plane fitting without implying browser presentation or full-source scanning performance.
import {performance} from 'node:perf_hooks';
import {filterPointsByBounds} from '../ApplicationSystem/public/PointCloud/PointFilter.mjs';
import {fitPointPlane} from '../ApplicationSystem/public/PointCloud/PlaneFit.mjs';
import {downsamplePointVoxels} from '../ApplicationSystem/public/PointCloud/PointVoxelSample.mjs';
const results = [];
for (const count of [10000, 100000]) {
  const coordinates = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    coordinates[i * 3] = 500000 + i % 100;
    coordinates[i * 3 + 1] = 4000000 + Math.floor(i / 100);
    coordinates[i * 3 + 2] = 100 + (i % 3 - 1) * .01;
  }
  const start = performance.now();
  const selected = filterPointsByBounds({count, coordinates}, [500000,4000000,99,500099,4001000,101]);
  const selectionMs = performance.now() - start;
  const voxelStart = performance.now();
  const reduced = downsamplePointVoxels(selected, 2);
  const voxelMs = performance.now() - voxelStart;
  if (reduced.count < 1 || reduced.count > selected.count) throw Error('Invalid voxel benchmark result.');
  const fitStart = performance.now();
  const fit = fitPointPlane(selected);
  const fitMs = performance.now() - fitStart;
  if (selected.count !== count || fit.rms > .02) throw Error('Invalid plane benchmark result.');
  results.push({count, selectionMs, voxelMs, voxelRetained: reduced.count, fitMs, rms: fit.rms, observedRssBytes: process.memoryUsage().rss});
}
console.log(JSON.stringify({endpoint: 'in-memory sampled region selection, voxel reduction and orthogonal plane fit; excludes source I/O and browser rendering', results}));
