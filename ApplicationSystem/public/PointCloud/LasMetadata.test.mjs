// Nodevision/ApplicationSystem/public/PointCloud/LasMetadata.test.mjs
// This test verifies bounded LAS projection-record discovery and rejects malformed variable-length records without assigning an unverified CRS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectLasProjectionMetadata } from './LasMetadata.mjs';

function fixture() {
  const bytes = new Uint8Array(227 + 54 + 8);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('LASF_Projection'), 229);
  view.setUint16(227 + 18, 34735, true);
  view.setUint16(227 + 20, 8, true);
  return {bytes, view, header: {headerSize: 227, pointOffset: bytes.length, variableLengthRecords: 1}};
}
test('reports presence of GeoTIFF metadata without inferring its contents', () => {
  const {bytes, header} = fixture();
  assert.deepEqual(inspectLasProjectionMetadata(bytes, header), {projectionRecords: ['GeoTIFF keys'], crs: 'unknown', wkt: null, wktTruncated: false, wktRecords: 0});
});
test('rejects record counts, truncation and overlap without accessing point records', () => {
  const {bytes, header, view} = fixture();
  assert.throws(() => inspectLasProjectionMetadata(bytes, {...header, variableLengthRecords: 4097}), /budget/);
  assert.throws(() => inspectLasProjectionMetadata(bytes.subarray(0, 230), header), /bounded preview/);
  view.setUint16(227 + 20, 9, true);
  assert.throws(() => inspectLasProjectionMetadata(bytes, header), /overlaps/);
});


test('retains WKT as inert source text without assigning a CRS', () => {
  const {bytes, header, view} = fixture();
  view.setUint16(227 + 18, 2112, true);
  bytes.set(new TextEncoder().encode('GEOGCS[]'), 227 + 54);
  const metadata = inspectLasProjectionMetadata(bytes, header);
  assert.equal(metadata.wkt, 'GEOGCS[]');
  assert.equal(metadata.wktRecords, 1);
  assert.equal(metadata.crs, 'unknown');
});

test('limits WKT text while retaining the fact that the record was truncated', () => {
  const length = 17000;
  const bytes = new Uint8Array(227 + 54 + length);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('LASF_Projection'), 229);
  view.setUint16(227 + 18, 2112, true);
  view.setUint16(227 + 20, length, true);
  bytes.fill(65, 227 + 54);
  const metadata = inspectLasProjectionMetadata(bytes, {headerSize: 227, pointOffset: bytes.length, variableLengthRecords: 1});
  assert.equal(metadata.wkt.length, 16384);
  assert.equal(metadata.wktTruncated, true);
});
