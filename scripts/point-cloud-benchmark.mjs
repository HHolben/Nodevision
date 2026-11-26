// Nodevision/scripts/point-cloud-benchmark.mjs
// Measure bounded prefix decoding against synthetic LAS record counts without implying whole-cloud rendering performance.
import { performance } from 'node:perf_hooks';
import { decodeLasPoints } from '../ApplicationSystem/public/PointCloud/LasPoints.mjs';
import { createPointBuffers } from '../ApplicationSystem/public/PointCloud/PointBuffers.mjs';

const recordLength = 20;
const results = [];
for (const pointCount of [10000, 100000, 1000000]) {
  const count = Math.min(pointCount, 100000);
  const bytes = new Uint8Array(count * recordLength);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < count; i++) {
    view.setInt32(i * recordLength, i, true);
    view.setInt32(i * recordLength + 4, -i, true);
    view.setInt32(i * recordLength + 8, i % 100, true);
  }
  const header = {pointCount, recordLength, format: 0, scale: [.01, .01, .01], origin: [500000, 4000000, 0]};
  const start = performance.now();
  const decoded = decodeLasPoints(bytes, header);
  const durationMs = performance.now() - start;
  if (decoded.count !== count || decoded.coordinates[(count - 1) * 3] !== 500000 + (count - 1) * .01) throw Error('Point decode assertion failed.');
  const bufferStart = performance.now();
  const buffers = createPointBuffers(decoded);
  const bufferMs = performance.now() - bufferStart;
  if (buffers.positions.length !== count * 3) throw Error('Point buffer assertion failed.');
  const renderBufferBytes = buffers.positions.byteLength + buffers.colors.byteLength;
  const outputBytes = Object.values(decoded).reduce((sum, value) => sum + (ArrayBuffer.isView(value) ? value.byteLength : 0), 0);
  results.push({declaredPoints: pointCount, decodedPoints: count, inputBytes: bytes.byteLength, outputBytes, renderBufferBytes, durationMs, bufferMs});
}
console.log(JSON.stringify({endpoint: 'synthetic bounded LAS prefix decoding and CPU buffer construction; excludes file I/O, GPU upload and rendering', results}));
