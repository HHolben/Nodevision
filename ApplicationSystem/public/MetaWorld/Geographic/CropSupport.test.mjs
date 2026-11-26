// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/CropSupport.test.mjs
// This test checks exact bilinear support for a known rectangular geographic crop after bounded mask construction.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cropSupport } from './CropSupport.mjs';
import { rectangle } from './CropGeometry.mjs';

test('retains the exact sample support of an interior rectangle', () => {
  const width = 12, height = 12;
  const data = Float64Array.from({length:width * height}, (_, index) => index);
  const result = cropSupport({width,height}, rectangle([2,3,7,8]), data);
  assert.equal(result.supportSamples, 36);
  assert.equal(result.min, 38);
  assert.equal(result.max, 103);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = data[y * width + x];
    if (x >= 2 && x <= 7 && y >= 3 && y <= 8) assert.equal(value, y * width + x);
    else assert.ok(Number.isNaN(value));
  }
});
