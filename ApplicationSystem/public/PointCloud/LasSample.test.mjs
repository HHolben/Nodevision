// Nodevision/ApplicationSystem/public/PointCloud/LasSample.test.mjs
// This test verifies bounded single-response LAS sampling, malformed server behavior and coordinate precision.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLasSample, LAS_SAMPLE_BYTES } from './LasSample.mjs';

function fixture() {
  const bytes = new Uint8Array(267);
  const view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]);
  view.setUint8(24, 1);
  view.setUint8(25, 2);
  view.setUint16(94, 227, true);
  view.setUint32(96, 227, true);
  view.setUint16(105, 20, true);
  view.setUint32(107, 2, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, .01, true);
  view.setFloat64(155, 500000, true);
  view.setInt32(227, 123, true);
  return bytes;
}

test('reads one bounded response and decodes points relative to their source offsets', async () => {
  const bytes = fixture();
  const result = await loadLasSample('/Notebook/a.las', undefined, async (url, options) => {
    assert.equal(options.headers.Range, `bytes=0-${LAS_SAMPLE_BYTES - 1}`);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'same-origin');
    return new Response(bytes, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`}});
  });
  assert.equal(result.header.pointCount, 2);
  assert.equal(result.points.count, 2);
  assert.equal(result.points.coordinates[0], 500001.23);
});

test('rejects full downloads, invalid lengths and truncated records', async () => {
  let cancelled = false;
  await assert.rejects(() => loadLasSample('x', undefined, async () => ({status: 200, ok: true, body: {cancel: async () => { cancelled = true; }}})), /bounded/);
  assert.equal(cancelled, true);
  const bytes = fixture();
  await assert.rejects(() => loadLasSample('x', undefined, async () => new Response(bytes, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/230`}})), /Invalid byte range/);
  await assert.rejects(() => loadLasSample('x', undefined, async () => new Response(bytes.subarray(0, 230), {status: 206, headers: {'content-range': 'bytes 0-266/267'}})), /Incomplete/);
});

test('bounds work for a million-point file and distinguishes source and displayed counts', async () => {
  const sourceSize = 227 + 1000000 * 20;
  const source = new Uint8Array(sourceSize);
  source.set(fixture());
  const view = new DataView(source.buffer);
  view.setUint32(107, 1000000, true);
  for (let i = 0; i < 1000000; i++) view.setInt32(227 + i * 20, i, true);
  const prefix = source.subarray(0, LAS_SAMPLE_BYTES);
  const sample = await loadLasSample('x', undefined, async (url, options) => {
    assert.equal(options.headers.Range, `bytes=0-${LAS_SAMPLE_BYTES - 1}`);
    return new Response(prefix, {status: 206, headers: {'content-range': `bytes 0-${prefix.length - 1}/${sourceSize}`}});
  });
  assert.equal(sample.header.pointCount, 1000000);
  assert.equal(sample.points.count, 100000);
  assert.equal(sample.sampledBytes, LAS_SAMPLE_BYTES);
  assert.equal(sample.points.coordinates[(sample.points.count - 1) * 3], 500999.99);
});

test('reports point records beyond the bounded prefix without downloading the source', async () => {
  const bytes = fixture().subarray(0, 227);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint32(96, LAS_SAMPLE_BYTES + 16, true);
  view.setUint32(107, 1, true);
  await assert.rejects(() => loadLasSample('x', undefined, async () => new Response(bytes, {
    status: 206,
    headers: {'content-range': `bytes 0-226/${LAS_SAMPLE_BYTES + 100}`}
  })), /beyond the preview byte budget/);
});

test('samples source indices across a complete million-point bounded response', async () => {
  const count = 1000000;
  const bytes = new Uint8Array(227 + count * 20);
  bytes.set(fixture());
  const view = new DataView(bytes.buffer);
  view.setUint32(107, count, true);
  for (let i = 0; i < count; i++) view.setInt32(227 + i * 20, i, true);
  const result = await loadLasSample('x', undefined, async (url, options) => {
    assert.equal(options.headers.Range, `bytes=0-${bytes.length - 1}`);
    return new Response(bytes, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`}});
  }, bytes.length);
  assert.equal(result.sampling, 'distributed source indices');
  assert.equal(result.points.count, 100000);
  assert.equal(result.points.sourceIndices[0], 0);
  assert.equal(result.points.sourceIndices[99999], 999999);
  assert.equal(result.points.coordinates[99999 * 3], 509999.99);
  const index = result.points.sourceIndices[50000];
  assert.equal(result.points.coordinates[50000 * 3], 500000 + index * .01);
});

test('a partial or larger response remains explicitly a prefix, never a distributed sample', async () => {
  const bytes = fixture();
  const view = new DataView(bytes.buffer);
  view.setUint32(107, 1000000, true);
  const result = await loadLasSample('x', undefined, async (url, options) => {
    assert.equal(options.headers.Range, `bytes=0-${LAS_SAMPLE_BYTES - 1}`);
    return new Response(bytes, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/40000000`}});
  }, 40000000);
  assert.equal(result.sampling, 'source-order prefix');
  assert.equal(result.points.count, 2);
  assert.equal(result.points.sourceIndices, null);
});
