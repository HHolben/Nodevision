// Nodevision/ApplicationSystem/public/PointCloud/LasStreamSample.test.mjs
// This test verifies bounded full-stream LAS selection, source identity, cancellation, record-boundary handling and malformed responses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { streamLasSample } from './LasStreamSample.mjs';

function source(count) {
  const bytes = new Uint8Array(227 + count * 20);
  const view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]);
  view.setUint8(24, 1); view.setUint8(25, 2);
  view.setUint16(94, 227, true); view.setUint32(96, 227, true);
  view.setUint16(105, 20, true); view.setUint32(107, count, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, .01, true);
  view.setFloat64(155, 500000, true);
  for (let i = 0; i < count; i++) view.setInt32(227 + i * 20, i, true);
  return bytes;
}
function response(bytes, chunkSize = 65537) {
  let position = 0;
  const body = new ReadableStream({pull(controller) {
    if (position === bytes.length) return controller.close();
    const end = Math.min(position + chunkSize, bytes.length);
    controller.enqueue(bytes.subarray(position, end));
    position = end;
  }});
  return new Response(body, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`}});
}

test('streams distributed samples and preserves endpoint indices and coordinates', async () => {
  for (const count of [10000, 100000, 2000000]) {
    const bytes = source(count);
    let progress = 0;
    const sample = await streamLasSample('x', bytes.length, undefined, async (url, options) => {
      assert.equal(options.headers.Range, `bytes=0-${bytes.length - 1}`);
      return response(bytes);
    }, value => { progress = value; });
    const retained = Math.min(count, 100000);
    assert.equal(sample.points.count, retained);
    assert.equal(sample.points.sourceIndices[retained - 1], count - 1);
    assert.equal(sample.points.coordinates[(retained - 1) * 3], 500000 + (count - 1) * .01);
    assert.equal(progress, bytes.length);
    assert.equal(sample.sampledBytes, bytes.length);
    assert.equal(sample.sampling, count > retained ? 'distributed source indices (full stream)' : 'all source points');
  }
});

test('rejects changed size, truncated response and cancellation', async () => {
  const bytes = source(2);
  await assert.rejects(() => streamLasSample('x', bytes.length + 1, undefined, async () => response(bytes)), /source changed/);
  const short = new Response(bytes.subarray(0, bytes.length - 1), {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`}});
  await assert.rejects(() => streamLasSample('x', bytes.length, undefined, async () => short), /Incomplete/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => streamLasSample('x', bytes.length, controller.signal, async () => response(bytes)), {name: 'AbortError'});
});

test('aborting after progress cancels an in-flight stream', async () => {
  const bytes = source(300000);
  const controller = new AbortController();
  let progressEvents = 0;
  await assert.rejects(() => streamLasSample('x', bytes.length, controller.signal, async () => response(bytes, 50000), () => {
    progressEvents++;
    controller.abort();
  }), {name: 'AbortError'});
  assert.equal(progressEvents, 1);
});
