// Nodevision/scripts/benchmark-las-sampling.mjs
// Measure bounded LAS prefix and distributed-index selection on deterministic in-memory fixtures without claiming browser or file I/O timings.
import {performance} from 'node:perf_hooks';
import {loadLasSample} from '../ApplicationSystem/public/PointCloud/LasSample.mjs';
import {orderPointsForDensity} from '../ApplicationSystem/public/PointCloud/PointDisplayOrder.mjs';
import {createPointBuffers} from '../ApplicationSystem/public/PointCloud/PointBuffers.mjs';

const results = [];
for (const count of [10000, 100000, 1000000]) {
  const bytes = new Uint8Array(227 + count * 20);
  const view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]);
  view.setUint8(24, 1); view.setUint8(25, 2);
  view.setUint16(94, 227, true); view.setUint32(96, 227, true);
  view.setUint16(105, 20, true); view.setUint32(107, count, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, .01, true);
  for (let i = 0; i < count; i++) view.setInt32(227 + i * 20, i, true);
  for (const mode of ['prefix', 'distributed']) {
    const start = performance.now();
    const sample = await loadLasSample('fixture', undefined, async (url, options) => {
      const end = Math.min(Number(options.headers.Range.split('-')[1]), bytes.length - 1);
      return new Response(bytes.subarray(0, end + 1), {status: 206, headers: {'content-range': `bytes 0-${end}/${bytes.length}`}});
    }, mode === 'distributed' ? bytes.length : null);
    const sampleMs = performance.now() - start;
    const orderStart = performance.now();
    const points = orderPointsForDensity(sample.points);
    const orderMs = performance.now() - orderStart;
    const bufferStart = performance.now();
    createPointBuffers(points);
    const bufferMs = performance.now() - bufferStart;
    if (sample.points.count !== Math.min(count, 100000)) throw Error('Unexpected sample count.');
    results.push({count, mode, actualSampling: sample.sampling, displayed: points.count, sampledBytes: sample.sampledBytes, sampleMs, orderMs, bufferMs, observedRssBytes: process.memoryUsage().rss});
  }
}
console.log(JSON.stringify({endpoint: 'in-memory LAS response, sample/decode, ordering and CPU buffers; excludes file I/O, GPU and browser', results}));
