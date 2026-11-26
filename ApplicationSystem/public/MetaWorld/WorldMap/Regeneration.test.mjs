// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/Regeneration.test.mjs
// This test checks that recropping preserves image world positions and fails closed for stale or ambiguous geographic frames.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageryLayer } from './ImageryModel.mjs';
import { remapWorldMapForRegeneration } from './Regeneration.mjs';

function fixture() {
  const controls = [{source:[0,0],target:[10,20]},{source:[100,0],target:[60,20]},{source:[0,100],target:[10,70]}];
  const layer = createImageryLayer({id:'photo',path:'/Notebook/photo.png',width:100,height:100,controls});
  const current = {terrainSource:'geographic',position:[100,0,200],geographic:{projection:'EPSG:26917',horizontalScale:1},worldMap:{version:1,operations:[],biomes:[],wildlife:[],imageryLayers:[layer]}};
  return {current,next:structuredClone(current)};
}

test('rebases imagery control points while retaining their world positions', () => {
  const {current,next} = fixture();
  next.position = [120,0,170];
  const result = remapWorldMapForRegeneration(current,next);
  const old = current.worldMap.imageryLayers[0], adjusted = result.worldMap.imageryLayers[0];
  for (let index = 0; index < old.controls.length; index++) {
    assert.equal(old.controls[index].target[0] + current.position[0], adjusted.controls[index].target[0] + result.position[0]);
    assert.equal(old.controls[index].target[1] + current.position[2], adjusted.controls[index].target[1] + result.position[2]);
  }
  assert.notDeepEqual(adjusted.controls, old.controls);
  assert.deepEqual(next.worldMap.imageryLayers[0], old);
});

test('rejects changed scale, lost layers and stale concurrent layer edits', () => {
  for (const change of [next => {next.geographic.horizontalScale = 2;},next => {delete next.worldMap.imageryLayers;},next => {next.worldMap.imageryLayers[0].opacity = .3;},next => {next.terrainSource = 'procedural';}]) {
    const {current,next} = fixture(); change(next);
    assert.throws(() => remapWorldMapForRegeneration(current,next));
  }
});

test('also preserves terrain-local brush points and wildlife exclusion centers', () => {
  const {current,next} = fixture();
  delete current.worldMap.imageryLayers;
  current.worldMap.operations.push({id:'brush',tool:'raise',points:[[8,9],[10,11]],radius:2,strength:1,falloff:0});
  current.worldMap.wildlife.push({id:'rule',creatureDocument:'/Notebook/hare.html',speciesId:'hare',enabled:true,biomes:['forest'],rate:1,localCap:1,worldCap:1,minDistance:2,maxDistance:4,groupMin:1,groupMax:1,probability:1,minElevation:0,maxElevation:10,maxSlope:1,startHour:0,endHour:24,exclusions:[[12,13,4]]});
  next.worldMap = structuredClone(current.worldMap);
  next.position = [120,0,170];
  const result = remapWorldMapForRegeneration(current,next);
  assert.deepEqual(result.worldMap.operations[0].points, [[-12,39],[-10,41]]);
  assert.deepEqual(result.worldMap.wildlife[0].exclusions, [[-8,43,4]]);
  assert.deepEqual(current.worldMap.operations[0].points, [[8,9],[10,11]]);
});
