// Nodevision/scripts/session3-geospatial-fixtures.mjs
// Generate small deterministic, nonhistorical imagery, elevation and LAS fixtures in an explicitly chosen directory for manual Nodevision acceptance.
import fs from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { writeArrayBuffer } from '../ApplicationSystem/public/vendor/geographic/reader.mjs';

const directory = process.argv[2];
if (!directory) throw Error('Provide a disposable output directory; existing fixture files are never overwritten.');
await fs.mkdir(directory, {recursive:true});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type), result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  name.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
  return result;
}
const width = 128, height = 128;
const rgb = new Uint8Array(width * height * 3), scanlines = Buffer.alloc(height * (1 + width * 3));
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const k = (y * width + x) * 3, value = ((x >> 4) + (y >> 4)) % 2 ? 210 : 60;
    rgb.set([value, x * 2, y * 2], k);
    scanlines.set(rgb.subarray(k, k + 3), y * (1 + width * 3) + 1 + x * 3);
  }
}
const pngHeader = Buffer.alloc(13);
pngHeader.writeUInt32BE(width, 0);
pngHeader.writeUInt32BE(height, 4);
pngHeader[8] = 8;
pngHeader[9] = 2;
const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', pngHeader), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0))]);
const geo = () => ({width,height,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1});
const elevation = Float32Array.from({length:width * height}, (_, i) => 100 + (i % width) / 32);
const files = new Map([
  ['synthetic-elevation-26917.tif', Buffer.from(writeArrayBuffer(elevation, geo()))],
  ['synthetic-rgb-26917.tif', Buffer.from(writeArrayBuffer(rgb, geo()))],
  ['synthetic-reference.png', png]
]);
const count = 10000, las = Buffer.alloc(227 + count * 20), view = new DataView(las.buffer, las.byteOffset, las.byteLength);
las.write('LASF', 0);
view.setUint8(24, 1);
view.setUint8(25, 2);
view.setUint16(94, 227, true);
view.setUint32(96, 227, true);
view.setUint16(105, 20, true);
view.setUint32(107, count, true);
for (const offset of [131,139,147]) view.setFloat64(offset, .01, true);
for (const [offset, value] of [[179,99],[187,0],[195,99],[203,0],[211,2],[219,2]]) view.setFloat64(offset, value, true);
for (let i = 0; i < count; i++) {
  const at = 227 + i * 20;
  view.setInt32(at, (i % 100) * 100, true);
  view.setInt32(at + 4, Math.floor(i / 100) * 100, true);
  view.setInt32(at + 8, 200, true);
  view.setUint16(at + 12, i % 65536, true);
  view.setUint8(at + 14, 9);
  view.setUint8(at + 15, i % 2 ? 2 : 3);
}
files.set('synthetic-plane.las', las);
const projected = Buffer.from(las), projectedView = new DataView(projected.buffer, projected.byteOffset, projected.byteLength);
projectedView.setFloat64(155, 410000, true);
projectedView.setFloat64(163, 4011000, true);
for (const [offset, value] of [[179,410099],[187,410000],[195,4011000],[203,4010901]]) projectedView.setFloat64(offset, value, true);
for (let i = 0; i < count; i++) projectedView.setInt32(227 + i * 20 + 4, -Math.floor(i / 100) * 100, true);
files.set('synthetic-projected-plane.las', projected);
for (const [name, data] of files) {
  await fs.writeFile(path.join(directory, name), data, {flag:'wx'});
  console.log(`${name}: ${data.length} bytes`);
}
console.log('Synthetic fixtures only: one LAS is local; the projected LAS uses documented EPSG:26917 coordinates but has no embedded CRS record. No historical scene is represented.');
