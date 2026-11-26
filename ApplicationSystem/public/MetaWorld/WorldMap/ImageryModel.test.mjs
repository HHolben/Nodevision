// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryModel.test.mjs
// This test verifies affine image metadata, non-destructive source paths, control-point degeneracy and fail-closed persistence validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageryLayer, validateImageryLayers } from './ImageryModel.mjs';

const controls = [{source:[0,0],target:[10,20]},{source:[100,0],target:[60,20]},{source:[0,100],target:[10,70]},{source:[100,100],target:[60,70]}];
function layer() { return createImageryLayer({id:'image-1', path:'/Notebook/historic.png', width:100, height:100, controls, acquisitionDate:'2011', attribution:'Local photograph'}); }

test('saves source identity, transformation and control points with an exact affine fit', () => {
  const original = layer(), saved = JSON.parse(JSON.stringify(original));
  validateImageryLayers([saved]);
  assert.equal(saved.path, '/Notebook/historic.png');
  assert.equal(saved.acquisitionDate, '2011');
  assert.ok(saved.registration.rms < 1e-10);
  assert.deepEqual(saved.controls, controls);
});

test('rejects degenerate, forged, unsafe or oversized metadata', () => {
  assert.throws(() => createImageryLayer({id:'a', path:'/Notebook/x.png', width:100, height:100, controls:controls.slice(0,2)}));
  assert.throws(() => createImageryLayer({id:'a', path:'/Notebook/x.png', width:100, height:100, controls:[controls[0],controls[1],{source:[50,0],target:[20,20]}]}));
  for (const path of ['/Notebook/../private.png','https://example.com/x.png','/Notebook/%2e%2e/x.png']) assert.throws(() => validateImageryLayers([{...layer(), path}]));
  const forged = layer(); forged.registration.matrix[0][0] += 1;
  assert.throws(() => validateImageryLayers([forged]), /does not match/);
  assert.throws(() => validateImageryLayers([{...layer(), width:8192, height:8192}]), /budget/);
  assert.throws(() => validateImageryLayers([{...layer(), acquisitionDate:'2011-02-29'}]), /provenance/);
  assert.doesNotThrow(() => validateImageryLayers([{...layer(), acquisitionDate:'2012-02-29'}]));
});
