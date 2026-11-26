// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/HighResolution.test.mjs
// This test exercises an offline one-meter elevation raster through crop, terrain sampling, and geographic recipe persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterMetadata, windowBudget } from './RasterMetadata.mjs';
import { importCrop } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';
import { createGeographicTerrain } from './Terrain.mjs';
import { voxelWorldForm, definitionFromVoxelForm } from '../ProceduralVoxelWorld/VoxelAuthoringDefinition.mjs';
import { validateVoxelWorld } from '../ProceduralVoxelWorld/VoxelWorldDefinition.mjs';

for (const width of [128, 256, 512]) test(`${width}-sample one-meter DEM preserves orientation and metadata after save and reopen`, async () => {
  const samples = Float32Array.from({length: width * width}, (_, i) => 100 + (i % width) / 16 + Math.floor(i / width) / 32);
  const bytes = writeArrayBuffer(samples, {
    width, height: width, ModelPixelScale: [1, 1, 0], ModelTiepoint: [0, 0, 0, 676000, 4358000, 0],
    GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32634, GTRasterTypeGeoKey: 1
  });
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/test-dem.tif', sha256: 'a'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
  const geographic = finishRecipe(await importCrop(source, settings), settings);
  const definition = validateVoxelWorld(definitionFromVoxelForm({...voxelWorldForm(), terrainSource: 'geographic', geographic}));
  const restored = validateVoxelWorld(JSON.parse(JSON.stringify(definition)));
  assert.equal(restored.geographic.elevation.crs, 32634);
  assert.equal(restored.geographic.elevation.verticalUnits, 'unknown');
  assert.equal(restored.geographic.elevation.verticalCrsCode, null);
  assert.deepEqual(restored.geographic.elevation.resolution, [1, -1]);
  assert.equal(restored.geographic.elevation.asset.path, '/Notebook/test-dem.tif');
  const before = createGeographicTerrain(definition).terrainSampler;
  const after = createGeographicTerrain(restored).terrainSampler;
  assert.deepEqual(after.sample(40, 40), before.sample(40, 40));
  assert.ok(before.sample(60, 40).elevation > before.sample(40, 40).elevation);
  assert.ok(before.sample(40, 60).elevation > before.sample(40, 40).elevation);
  const frame = after.coordinateFrame;
  const north = frame.projectedToWorld([geographic.origin[0], geographic.origin[1] + 1, 100]);
  assert.equal(north[2], -1);
});


test('one-kilometer, one-meter window explicitly exceeds the current conservative working-memory estimate', async () => {
  const image = {getFileDirectory: () => ({loadValueIndexed: async () => 1024 * 1024 * 4})};
  const metadata = {width: 1024, height: 1024, tileWidth: 1024, tileHeight: 1024, bits: 32, tiled: true};
  await assert.rejects(() => windowBudget(image, metadata, [0, 0, 1024, 1024]), /Estimated peak import memory exceeds/);
});

test('rejects unsupported NAD83 Albers and UTM zones rather than assuming a projection', async () => {
  for (const epsg of [26918, 6350]) {
    const bytes = writeArrayBuffer(Float32Array.from([1, 2, 3, 4]), {
      width: 2, height: 2, ModelPixelScale: [1, 1, 0], ModelTiepoint: [0, 0, 0, 500000, 4000000, 0],
      GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: epsg, GTRasterTypeGeoKey: 1
    });
    const image = await (await fromArrayBuffer(bytes)).getImage();
    assert.throws(() => rasterMetadata(image), new RegExp(`Unsupported CRS ${epsg}`));
  }
});

test('rejects required support with the seamless 3DEP NoData sentinel', async () => {
  const values = new Float32Array(16 * 16).fill(100);
  values[8 * 16 + 8] = -999999;
  const bytes = writeArrayBuffer(values, {
    width: 16, height: 16, ModelPixelScale: [1, 1, 0], ModelTiepoint: [0, 0, 0, 676000, 4358000, 0],
    GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32634, GTRasterTypeGeoKey: 1, GDAL_NODATA: '-999999'
  });
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/nodata.tif', sha256: 'b'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
  await assert.rejects(() => importCrop(source, settings), error => error.diagnostic?.code === 'NODATA');
});
