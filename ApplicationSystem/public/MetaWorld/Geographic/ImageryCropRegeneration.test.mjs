// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/ImageryCropRegeneration.test.mjs
// This test preserves registered image world positions through two synthetic geographic crop recipes and a validated world save/reopen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { rasterMetadata } from './RasterMetadata.mjs';
import { importCrop } from './WindowImport.mjs';
import { finishRecipe } from './RecipeV2.mjs';
import { unprojectIn } from './Coordinates.mjs';
import { geographicRegenerationPosition } from './Placement.mjs';
import { definitionFromVoxelForm, voxelWorldForm } from '../ProceduralVoxelWorld/VoxelAuthoringDefinition.mjs';
import { validateVoxelWorld } from '../ProceduralVoxelWorld/VoxelWorldDefinition.mjs';
import { createImageryLayer } from '../WorldMap/ImageryModel.mjs';
import { remapWorldMapForRegeneration } from '../WorldMap/Regeneration.mjs';

test('real crop recipe changes keep imagery control targets in their original world positions', async () => {
  const width = 128, bytes = writeArrayBuffer(new Float32Array(width * width).fill(100), {width,height:width,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1});
  const image = await (await fromArrayBuffer(bytes)).getImage();
  const source = {image,asset:async () => ({path:'/Notebook/dem.tif',sha256:'d'.repeat(64)}),stats:() => ({})};
  const base = {crop:rasterMetadata(image).bounds,fitCoverage:true,horizontalScale:1,verticalExaggeration:1};
  const oldRecipe = finishRecipe(await importCrop(source,base),base);
  const sw = unprojectIn([410020,4010895],26917), ne = unprojectIn([410100,4010980],26917);
  const cropped = {...base,crop:[sw[0],sw[1],ne[0],ne[1]]};
  const newRecipe = finishRecipe(await importCrop(source,cropped),cropped);
  const current = definitionFromVoxelForm({...voxelWorldForm(),seed:'42',terrainSource:'geographic',geographic:oldRecipe,vegetation:false});
  const layer = createImageryLayer({id:'photo',path:'/Notebook/photo.png',width:100,height:100,controls:[{source:[0,0],target:[10,20]},{source:[100,0],target:[60,20]},{source:[0,100],target:[10,70]}]});
  current.worldMap = {version:1,operations:[],biomes:[],wildlife:[],imageryLayers:[layer]};
  const next = definitionFromVoxelForm({...voxelWorldForm(current),terrainSource:'geographic',geographic:newRecipe},current);
  next.position = geographicRegenerationPosition(current,next);
  const saved = validateVoxelWorld(JSON.parse(JSON.stringify(remapWorldMapForRegeneration(current,next))));
  const point = saved.worldMap.imageryLayers[0].controls[0].target;
  assert.ok(Math.abs(current.position[0] + 10 - (saved.position[0] + point[0])) < 1e-8);
  assert.ok(Math.abs(current.position[2] + 20 - (saved.position[2] + point[1])) < 1e-8);
  assert.notDeepEqual(oldRecipe.origin,newRecipe.origin);
});
