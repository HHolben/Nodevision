// Nodevision/ApplicationSystem/public/PointCloud/LasHeader.test.mjs
// Verify bounded LAS parsing with synthetic headers and point records.

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLasHeader } from './LasHeader.mjs';
import { decodeLasPoints } from './LasPoints.mjs';

function fixture(minor = 2, format = 0, length = 20) {
  const headerSize = minor === 4 ? 375 : minor === 3 ? 235 : 227;
  const bytes = new Uint8Array(headerSize + length * 2), view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]); view.setUint8(24, 1); view.setUint8(25, minor);
  view.setUint16(94, headerSize, true); view.setUint32(96, headerSize, true);
  view.setUint8(104, format); view.setUint16(105, length, true); view.setUint32(107, 2, true);
  if (minor === 4) view.setBigUint64(247, 2n, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, .01, true);
  for (const offset of [155, 163, 171]) view.setFloat64(offset, 1000, true);
  for (const offset of [179, 195, 211]) view.setFloat64(offset, 1100, true);
  for (const offset of [187, 203, 219]) view.setFloat64(offset, 900, true);
  view.setInt32(headerSize, -120, true); view.setInt32(headerSize + 4, 250, true);
  view.setInt32(headerSize + 8, 75, true); view.setUint16(headerSize + 12, 1024, true);
  view.setUint8(headerSize + (format >= 6 ? 16 : 15), format >= 6 ? 42 : 0xe2);
  return {bytes, view, headerSize};
}

test('decodes LAS coordinates and legacy classification without losing offsets', () => {
  const {bytes, headerSize} = fixture();
  const header = parseLasHeader(bytes.subarray(0, headerSize), bytes.length);
  const points = decodeLasPoints(bytes.subarray(headerSize), header, 1);
  assert.deepEqual([...points.coordinates], [998.8, 1002.5, 1000.75]);
  assert.equal(points.intensity[0], 1024);
  assert.equal(points.classification[0], 2);
  assert.equal(header.crs, 'unknown');
});

test('reads LAS 1.4 extended count and classification', () => {
  const {bytes, headerSize} = fixture(4, 6, 30);
  const header = parseLasHeader(bytes.subarray(0, headerSize), bytes.length);
  assert.equal(header.pointCount, 2);
  assert.equal(decodeLasPoints(bytes.subarray(headerSize), header).classification[0], 42);
});

test('rejects invalid, compressed, truncated and excessive inputs', () => {
  const f = fixture();
  assert.throws(() => parseLasHeader(f.bytes.subarray(0, 100)));
  f.view.setUint8(104, 0x80); assert.throws(() => parseLasHeader(f.bytes), /Compressed/);
  f.view.setUint8(104, 0); assert.throws(() => parseLasHeader(f.bytes, f.headerSize + 1), /source size/);
  f.view.setFloat64(131, 0, true); assert.throws(() => parseLasHeader(f.bytes), /coordinate/);
  const g = fixture(); const header = parseLasHeader(g.bytes);
  assert.throws(() => decodeLasPoints(g.bytes.subarray(g.headerSize, g.headerSize + 1), header), /Incomplete/);
  assert.throws(() => decodeLasPoints(g.bytes, header, 100001), /budget/);
  const h = fixture(4, 6, 30); h.view.setBigUint64(247, 9007199254740992n, true);
  assert.throws(() => parseLasHeader(h.bytes), /safe addressing/);
});

test('decodes RGB and return flags in LAS 1.4 without allocating point objects', () => {
  const {bytes, view, headerSize} = fixture(4, 7, 36);
  view.setUint8(headerSize + 14, 0x32);
  view.setUint16(headerSize + 30, 65535, true);
  view.setUint16(headerSize + 32, 1234, true);
  view.setUint16(headerSize + 34, 5, true);
  const points = decodeLasPoints(bytes.subarray(headerSize), parseLasHeader(bytes), 1);
  assert.deepEqual([...points.rgb], [65535, 1234, 5]);
  assert.equal(points.returns[0], 2);
  assert.equal(points.returnCounts[0], 3);
});


test('decodes a later bounded record window using the supplied start index', () => {
  const {bytes, view, headerSize} = fixture();
  view.setInt32(headerSize + 20, 125, true);
  const header = parseLasHeader(bytes);
  const points = decodeLasPoints(bytes.subarray(headerSize + 20), header, 10, 1);
  assert.equal(points.start, 1);
  assert.equal(points.count, 1);
  assert.equal(points.coordinates[0], 1001.25);
  assert.throws(() => decodeLasPoints(bytes, header, 10, 3), /offset/);
});


test('rejects forged decoding metadata that would read past point records', () => {
  const {bytes, headerSize} = fixture();
  const header = parseLasHeader(bytes);
  assert.throws(() => decodeLasPoints(bytes.subarray(headerSize), {...header, format: 7}, 1), /metadata/);
  assert.throws(() => decodeLasPoints(bytes.subarray(headerSize), {...header, scale: [0, 1, 1]}, 1), /metadata/);
});
