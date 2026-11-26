// Nodevision/scripts/benchmark-las-stream.mjs
// Measure a deterministic large LAS full-stream index sample and prefix fallback with mock in-memory source reads and no browser rendering.
import { performance } from 'node:perf_hooks';
import { streamLasSample } from '../ApplicationSystem/public/PointCloud/LasStreamSample.mjs';
import { loadLasSample } from '../ApplicationSystem/public/PointCloud/LasSample.mjs';
const count = 2000000, bytes = new Uint8Array(227 + count * 20), view = new DataView(bytes.buffer);
bytes.set([76,65,83,70]); view.setUint8(24,1); view.setUint8(25,2);
view.setUint16(94,227,true); view.setUint32(96,227,true); view.setUint16(105,20,true); view.setUint32(107,count,true);
for (const offset of [131,139,147]) view.setFloat64(offset,.01,true);
for (let i = 0; i < count; i++) view.setInt32(227 + i * 20, i, true);
const fetchFile = async (url, options) => {
  const end = Math.min(Number(options.headers.Range.split('-')[1]), bytes.length - 1);
  let offset = 0;
  const body = new ReadableStream({pull(controller) {
    if (offset > end) return controller.close();
    const next = Math.min(offset + 65536, end + 1);
    controller.enqueue(bytes.subarray(offset, next)); offset = next;
  }});
  return new Response(body, {status: 206, headers: {'content-range': `bytes 0-${end}/${bytes.length}`}});
};
const results = [];
for (const mode of ['prefix','full-stream']) {
  const start = performance.now();
  const sample = mode === 'prefix' ? await loadLasSample('fixture', undefined, fetchFile, bytes.length) : await streamLasSample('fixture', bytes.length, undefined, fetchFile);
  const elapsedMs = performance.now() - start;
  const last = sample.points.sourceIndices?.[sample.points.count - 1] ?? sample.points.count - 1;
  if (sample.points.count !== 100000 || (mode === 'full-stream' && last !== count - 1)) throw Error('Invalid LAS stream benchmark sample.');
  results.push({mode, sourcePoints: count, decodedPoints: sample.points.count, lastSourceIndex: last, bytesRead: sample.sampledBytes, elapsedMs, observedRssBytes: process.memoryUsage().rss});
}
console.log(JSON.stringify({endpoint: 'in-memory streamed LAS sample/decode; excludes file I/O, browser and GPU', results}));
