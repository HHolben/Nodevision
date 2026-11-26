// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/VerticalMetadata.test.mjs
// This test verifies that GeoTIFF vertical-unit and reference metadata are retained and that unknown values are disclosed in the terrain preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterFixture } from './Fixtures.mjs';
import { rasterMetadata } from './RasterMetadata.mjs';
import { verticalMetadataSummary } from './CropPreview.mjs';
import { importCrop } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';

async function metadata(options) {
  const image = await (await fromArrayBuffer(rasterFixture(options))).getImage();
  return rasterMetadata(image);
}
test('preserves declared meter units and vertical CRS code', async () => {
  const result = await metadata({VerticalUnitsGeoKey: 9001, VerticalCSTypeGeoKey: 5703});
  assert.equal(result.verticalUnits, 'meters');
  assert.equal(result.verticalCrsCode, 5703);
  assert.match(verticalMetadataSummary(result), /5703; no vertical-datum conversion/);
});
test('discloses missing vertical information and rejects explicit non-meter units', async () => {
  const result = await metadata({});
  assert.equal(result.verticalUnits, 'unknown');
  assert.equal(result.verticalCrsCode, null);
  assert.match(verticalMetadataSummary(result), /unspecified; elevations are interpreted as meters/);
  assert.match(verticalMetadataSummary({}), /vertical datum is unknown/);
  await assert.rejects(metadata({VerticalUnitsGeoKey: 9003}), /units must be meters/);
});


test('retains declared vertical metadata across crop recipe serialization', async () => {
  const image = await (await fromArrayBuffer(rasterFixture({VerticalUnitsGeoKey: 9001, VerticalCSTypeGeoKey: 5703}))).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/synthetic.tif', sha256: 'c'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
  const saved = JSON.parse(JSON.stringify(finishRecipe(await importCrop(source, settings), settings)));
  assert.equal(saved.elevation.verticalUnits, 'meters');
  assert.equal(saved.elevation.verticalCrsCode, 5703);
});
