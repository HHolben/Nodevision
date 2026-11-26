// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/TennesseeTerrain.test.mjs
// This test verifies an explicitly NAD83 UTM zone 17N elevation crop through versioned world persistence and terrain-local orientation without assuming a vertical datum conversion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterMetadata } from './RasterMetadata.mjs';
import { importCrop, importLandcover } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';
import { createGeographicTerrain } from './Terrain.mjs';
import { showRecipe } from './CropPreview.mjs';
import { voxelWorldForm, definitionFromVoxelForm } from '../ProceduralVoxelWorld/VoxelAuthoringDefinition.mjs';
import { validateVoxelWorld } from '../ProceduralVoxelWorld/VoxelWorldDefinition.mjs';

test('NAD83 UTM 17N terrain is versioned, north-oriented and stable after save/reopen', async () => {
  const width = 128;
  const values = Float32Array.from({length: width * width}, (_, i) => 100 + (i % width) / 16 + Math.floor(i / width) / 32);
  const bytes = writeArrayBuffer(values, {width, height: width, ModelPixelScale: [1,1,0], ModelTiepoint: [0,0,0,410000,4011000,0], GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 26917, GeographicTypeGeoKey: 4269, VerticalUnitsGeoKey: 9001, VerticalCSTypeGeoKey: 5703, GTRasterTypeGeoKey: 1});
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/dem.tif', sha256: 'a'.repeat(64)}), stats: () => ({})};
  const meta = rasterMetadata(image);
  assert.ok(meta.bounds[0] > -84 && meta.bounds[2] < -78 && meta.bounds[1] > 35 && meta.bounds[3] < 38);
  const settings = {crop: meta.bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
  const geographic = finishRecipe(await importCrop(source, settings), settings);
  const def = validateVoxelWorld(definitionFromVoxelForm({...voxelWorldForm(), terrainSource: 'geographic', geographic}));
  const reopened = validateVoxelWorld(JSON.parse(JSON.stringify(def)));
  assert.equal(geographic.version, 3);
  assert.equal(geographic.projection, 'EPSG:26917');
  assert.equal(reopened.geographic.elevation.verticalCrsCode, 5703);
  const before = createGeographicTerrain(def).terrainSampler, after = createGeographicTerrain(reopened).terrainSampler;
  assert.deepEqual(after.sample(40,40), before.sample(40,40));
  assert.ok(before.sample(60,40).elevation > before.sample(40,40).elevation);
  assert.ok(before.sample(40,60).elevation > before.sample(40,40).elevation);
  assert.equal(after.coordinateFrame.projectedCrs, 'EPSG:26917');
  assert.equal(after.coordinateFrame.projectedToWorld([geographic.origin[0], geographic.origin[1] + 1, 100])[2], -1);
  const local = after.coordinateFrame.geographicToWorld([-82, 36, 100]);
  const roundTrip = after.coordinateFrame.worldToGeographic(local);
  assert.ok(Math.abs(roundTrip[0] + 82) < 1e-7 && Math.abs(roundTrip[1] - 36) < 1e-7);
  const context = {clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, fillRect() {}, fillText() {}, createImageData: (w,h) => ({data: new Uint8ClampedArray(w*h*4)}), putImageData() {}};
  const canvas = {width: 360, height: 220, getContext: () => context};
  const ui = {canvas, heightmap: canvas, status: {textContent: ''}};
  showRecipe(ui, geographic);
  assert.match(ui.status.textContent, /NAD83 EPSG:4269 \/ UTM 17N EPSG:26917/);
  assert.match(ui.status.textContent, /no vertical-datum conversion/);
});

test('NAD83 crop rejects cross-datum overlays and contradictory saved metadata', async () => {
  const bytes = writeArrayBuffer(new Float32Array(32 * 32).fill(100), {width: 32, height: 32, ModelPixelScale: [1,1,0], ModelTiepoint: [0,0,0,410000,4011000,0], GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 26917, GeographicTypeGeoKey: 4269, GTRasterTypeGeoKey: 1});
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/dem.tif', sha256: 'a'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
  await assert.rejects(() => importCrop(source, {...settings, regions: [{id: 'kml'}]}), /cross-datum/);
  await assert.rejects(() => importLandcover(source, {worldCrs: 26917}), /land-cover/);
  const geographic = finishRecipe(await importCrop(source, settings), settings);
  assert.throws(() => finishRecipe({plan: {worldCrs: 26917, bounds: [0,0,2,2]}, range: {min: 0, max: 1}, elevation: {}}, {...settings, kml: {path: '/Notebook/x.kml'}}), /KML/);
  const definition = definitionFromVoxelForm({...voxelWorldForm(), terrainSource: 'geographic', geographic});
  const bad = structuredClone(definition); bad.geographic.elevation.crs = 32634;
  assert.throws(() => validateVoxelWorld(bad), /Invalid cropped raster metadata/);
  const mismatch = structuredClone(definition); mismatch.geographic.geographicOrigin[0] += .01;
  assert.throws(() => validateVoxelWorld(mismatch), /origin does not match/);
  const conflictingImage = Object.create(image);
  conflictingImage.getGeoKeys = () => ({...image.getGeoKeys(), GeographicTypeGeoKey: 4326});
  assert.throws(() => rasterMetadata(conflictingImage), /conflicts/);
  const frame = createGeographicTerrain(definition).terrainSampler.coordinateFrame;
  assert.equal(frame.geographicCrs, 'EPSG:4269');
  assert.equal(frame.horizontalDatum, 'NAD83');
  assert.equal(frame.verticalDatum, 'unknown');
});
