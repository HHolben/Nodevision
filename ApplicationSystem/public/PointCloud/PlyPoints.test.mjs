// Nodevision/ApplicationSystem/public/PointCloud/PlyPoints.test.mjs
// This test checks point-only ASCII and binary PLY decoding, missing attributes, source identity and safe mesh or malformed-file rejection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePlyPoints } from './PlyPoints.mjs';

const ascii = `ply\nformat ascii 1.0\nelement vertex 2\nproperty double x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n500000.125 -2 3 255 0 12\n500000.25 4 -5 0 255 100\n`;
test('decodes ASCII coordinates and source RGB without inventing attributes', () => {
  const result = decodePlyPoints(new TextEncoder().encode(ascii));
  assert.equal(result.header.vertexCount, 2);
  assert.deepEqual([...result.points.coordinates], [500000.125, -2, 3, 500000.25, 4, -5]);
  assert.deepEqual([...result.points.rgb], [65535, 0, 3084, 0, 65535, 25700]);
  assert.equal(result.points.intensity, null);
  assert.equal(result.points.classification, null);
  assert.deepEqual([...result.points.sourceIndices], [0, 1]);
});

test('decodes little-endian binary points and rejects truncation', () => {
  const header = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\nelement vertex 2\nproperty double x\nproperty float y\nproperty float z\nend_header\n');
  const bytes = new Uint8Array(header.length + 32); bytes.set(header);
  const view = new DataView(bytes.buffer);
  view.setFloat64(header.length, -123456.125, true); view.setFloat32(header.length + 8, 2, true); view.setFloat32(header.length + 12, 3, true);
  view.setFloat64(header.length + 16, 456, true); view.setFloat32(header.length + 24, 5, true); view.setFloat32(header.length + 28, 6, true);
  assert.deepEqual([...decodePlyPoints(bytes).points.coordinates], [-123456.125, 2, 3, 456, 5, 6]);
  assert.throws(() => decodePlyPoints(bytes.subarray(0, bytes.length - 1)), /Incomplete/);
});

test('rejects face elements, unsupported layouts and invalid numeric values', () => {
  const encode = text => new TextEncoder().encode(text);
  assert.throws(() => decodePlyPoints(encode(ascii.replace('end_header', 'element face 1\nproperty list uchar int vertex_indices\nend_header'))), /non-point/);
  assert.throws(() => decodePlyPoints(encode(ascii.replace('format ascii', 'format binary_big_endian'))), /Unsupported/);
  assert.throws(() => decodePlyPoints(encode(ascii.replace('500000.125', 'NaN'))), /Invalid PLY x/);
  assert.throws(() => decodePlyPoints(encode(ascii.replace('property double x', 'property list uchar int x'))), /Unsupported/);
});


test('preserves optional normals and leaves unsupported color types unavailable', () => {
  const text = ascii.replace('property uchar red', 'property float nx\nproperty float ny\nproperty float nz\nproperty float red').replace('3 255 0 12', '3 0 0 1 1 0 12').replace('-5 0 255 100', '-5 0 1 0 0 255 100');
  const result = decodePlyPoints(new TextEncoder().encode(text));
  assert.deepEqual([...result.points.normals], [0, 0, 1, 0, 1, 0]);
  assert.equal(result.points.rgb, null);
});
