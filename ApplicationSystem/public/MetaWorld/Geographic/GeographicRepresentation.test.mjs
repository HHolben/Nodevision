// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/GeographicRepresentation.test.mjs
// This test exercises geographic terrain source identity and height queries across real voxel and polygonal runtime transitions without requiring a WebGL renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../lib/three/three.module.js';
import { fromArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterFixture } from './Fixtures.mjs';
import { rasterMetadata } from './RasterMetadata.mjs';
import { importCrop } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';
import { voxelWorldForm, definitionFromVoxelForm } from '../ProceduralVoxelWorld/VoxelAuthoringDefinition.mjs';
import { createProceduralVoxelWorld } from '../ProceduralVoxelWorld/ProceduralVoxelWorldRuntime.mjs';
import { voxelMaterialOptions } from '../ProceduralVoxelWorld/VoxelMaterialTestFixtures.mjs';

test('geographic source and metadata survive voxel/polygonal transitions', async () => {
  const image = await (await fromArrayBuffer(rasterFixture())).getImage();
  const source = {image, asset: async () => ({path: '/Notebook/synthetic.tif', sha256: 'd'.repeat(64)}), stats: () => ({})};
  const settings = {crop: rasterMetadata(image).bounds, fitCoverage: true, horizontalScale: .1, verticalExaggeration: 1};
  const geographic = finishRecipe(await importCrop(source, settings), settings);
  const definition = definitionFromVoxelForm({...voxelWorldForm(), seed: '42', terrainSource: 'geographic', geographic, vegetation: false});
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ok: false, status: 404, body: {cancel: async () => {}}});
  let runtime;
  let reopened;
  try {
    const root = createProceduralVoxelWorld(THREE, definition, [], voxelMaterialOptions);
    runtime = root.userData.terrainRuntime;
    assert.equal(await runtime.ready, true);
    const before = runtime.generator.terrainSampler.sample(4, 4);
    assert.equal(before.covered, true);
    assert.ok(Number.isFinite(before.elevation));
    const position = new THREE.Vector3(4, before.elevation, 4);
    for (let step = 0; step < 500 && !runtime.manager.loaded.size; step++) {
      runtime.update(position);
      if (step % 10 === 0) await new Promise(resolve => setImmediate(resolve));
    }
    assert.ok([...runtime.manager.loaded.values()].some(entry => entry.mesh?.geometry), 'Expected generated voxel geometry');
    assert.equal(await runtime.setRepresentation('polygonal'), true);
    assert.equal(runtime.representation, 'polygonal');
    assert.ok([...runtime.manager.loaded.values()].some(entry => entry.mesh?.geometry), 'Expected generated polygonal geometry');
    assert.deepEqual(runtime.generator.terrainSampler.sample(4, 4), before);
    assert.equal(runtime.generator.terrainSampler.coordinateFrame.projectedCrs, 'EPSG:32634');
    assert.equal(await runtime.setRepresentation('voxel'), true);
    assert.deepEqual(runtime.generator.terrainSampler.sample(4, 4), before);
    const map = {version: 1, biomes: [], wildlife: [], operations: [
      {id: 'raise', tool: 'raise', points: [[4, 4]], radius: 2, strength: .25, falloff: 0}
    ]};
    const heightBeforeEdit = runtime.generator.getSolidHeight(16, 16);
    runtime.setWorldMap(map, {minX: 2, maxX: 6, minZ: 2, maxZ: 6});
    const afterEdit = runtime.generator.getSolidHeight(16, 16);
    assert.notEqual(afterEdit, heightBeforeEdit);
    const saved = JSON.parse(JSON.stringify(runtime.serialize()));
    assert.equal(saved.geographic.projection, 'EPSG:32634');
    assert.deepEqual(saved.geographic.origin, definition.geographic.origin);
    assert.deepEqual(saved.worldMap, map);
    reopened = createProceduralVoxelWorld(THREE, saved, [], voxelMaterialOptions).userData.terrainRuntime;
    assert.equal(await reopened.ready, true);
    assert.equal(reopened.generator.getSolidHeight(16, 16), afterEdit);
    assert.equal(reopened.generator.terrainSampler.coordinateFrame.projectedCrs, 'EPSG:32634');
  } finally {
    reopened?.dispose();
    runtime?.dispose();
    globalThis.fetch = originalFetch;
  }
});
