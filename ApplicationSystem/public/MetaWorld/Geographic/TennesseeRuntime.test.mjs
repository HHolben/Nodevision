// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/TennesseeRuntime.test.mjs
// This test checks a synthetic NAD83 terrain world through runtime terrain-mode changes, map edits, serialization and reopening without requiring WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../lib/three/three.module.js';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterMetadata } from './RasterMetadata.mjs';
import { importCrop } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';
import { geographicRegenerationPosition } from './Placement.mjs';
import { voxelWorldForm, definitionFromVoxelForm } from '../ProceduralVoxelWorld/VoxelAuthoringDefinition.mjs';
import { createProceduralVoxelWorld } from '../ProceduralVoxelWorld/ProceduralVoxelWorldRuntime.mjs';
import { voxelMaterialOptions } from '../ProceduralVoxelWorld/VoxelMaterialTestFixtures.mjs';
import { createImageryLayer } from '../WorldMap/ImageryModel.mjs';

test('NAD83 terrain survives mode changes, map edit and runtime save/reopen', async () => {
  const width = 64;
  const bytes = writeArrayBuffer(new Float32Array(width * width).fill(100), {width, height: width, ModelPixelScale: [1,1,0], ModelTiepoint: [0,0,0,410000,4011000,0], GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 26917, GeographicTypeGeoKey: 4269, GTRasterTypeGeoKey: 1});
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/dem.tif', sha256: 'd'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: .1, verticalExaggeration: 1};
  const geographic = finishRecipe(await importCrop(source, settings), settings);
  const definition = definitionFromVoxelForm({...voxelWorldForm(), seed: '42', terrainSource: 'geographic', geographic, vegetation: false});
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ok: false, status: 404, body: {cancel: async () => {}}});
  let runtime, reopened;
  try {
    runtime = createProceduralVoxelWorld(THREE, definition, [], voxelMaterialOptions).userData.terrainRuntime;
    assert.equal(await runtime.ready, true);
    const before = runtime.generator.terrainSampler.sample(3, 3);
    assert.equal(before.covered, true);
    const position = new THREE.Vector3(3, before.elevation, 3);
    for (let step = 0; step < 500 && !runtime.manager.loaded.size; step++) {
      runtime.update(position);
      if (step % 10 === 0) await new Promise(resolve => setImmediate(resolve));
    }
    assert.ok([...runtime.manager.loaded.values()].some(entry => entry.mesh?.geometry));
    assert.equal(await runtime.setRepresentation('polygonal'), true);
    assert.deepEqual(runtime.generator.terrainSampler.sample(3, 3), before);
    assert.equal(await runtime.setRepresentation('voxel'), true);
    const imagery = createImageryLayer({id:'historical', path:'/Notebook/historic.tif', width:100, height:100, acquisitionDate:'2011', sourceGeoreference:{projectedCrs:'EPSG:26917',bounds:[410000,4010900,410100,4011000],orientation:'north-up',method:'embedded'}, controls:[{source:[0,0],target:[0,0]},{source:[100,0],target:[10,0]},{source:[0,100],target:[0,10]}]});
    const map = {version: 1, biomes: [], wildlife: [], imageryLayers:[imagery], operations: [{id: 'raise', tool: 'raise', points: [[3,3]], radius: 2, strength: .25, falloff: 0}]};
    const originalHeight = runtime.generator.getSolidHeight(12, 12);
    runtime.setWorldMap(map, {minX: 1, maxX: 5, minZ: 1, maxZ: 5});
    const editedHeight = runtime.generator.getSolidHeight(12, 12);
    assert.notEqual(editedHeight, originalHeight);
    const saved = JSON.parse(JSON.stringify(runtime.serialize()));
    assert.equal(saved.geographic.projection, 'EPSG:26917');
    assert.deepEqual(saved.worldMap, map);
    reopened = createProceduralVoxelWorld(THREE, saved, [], voxelMaterialOptions).userData.terrainRuntime;
    assert.equal(await reopened.ready, true);
    assert.equal(reopened.generator.getSolidHeight(12, 12), editedHeight);
    assert.deepEqual(reopened.serialize().worldMap.imageryLayers, [imagery]);
    assert.equal(reopened.generator.terrainSampler.coordinateFrame.geographicCrs, 'EPSG:4269');
  } finally { reopened?.dispose(); runtime?.dispose(); globalThis.fetch = originalFetch; }
});

test('regeneration rejects silently mixing different horizontal frames', () => {
  const current = {terrainSource: 'geographic', position: [0,0,0], geographic: {projection: 'EPSG:32634', origin: [500000,4000000]}};
  const next = {geographic: {version: 3, projection: 'EPSG:26917', origin: [410000,4011000], horizontalScale: 1}};
  assert.throws(() => geographicRegenerationPosition(current, next), /different horizontal datum/);
});
