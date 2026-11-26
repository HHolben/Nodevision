// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryOverlay.test.mjs
// This test verifies registered image drawing, local terrain placement, layer visibility and image-resource cleanup without requiring a browser canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageryLayer } from './ImageryModel.mjs';
import { createImageryOverlay } from './ImageryOverlay.mjs';

const controls = [{source:[0,0],target:[10,20]},{source:[100,0],target:[60,20]},{source:[0,100],target:[10,70]}];
const layer = () => createImageryLayer({id:'a',path:'/Notebook/image.png',width:100,height:100,controls,opacity:.5});

test('draws a source image in registered terrain-local coordinates and disposes it', () => {
  const images = [], calls = [], errors = [];
  const overlay = createImageryOverlay({redraw() {}, onError: error => errors.push(error), createImage: () => {const image = {naturalWidth:100,naturalHeight:100}; images.push(image); return image;}});
  const context = {save() {}, restore() {}, transform: (...args) => calls.push(args), drawImage: (...args) => calls.push(args)};
  const view = {x:0,z:0,width:200,height:200,metresPerPixel:1};
  overlay.draw(context, view, {x:5,z:7}, [layer()]);
  assert.equal(calls.length, 0);
  images[0].onload(); overlay.draw(context, view, {x:5,z:7}, [layer()]);
  calls[0].forEach((value, index) => assert.ok(Math.abs(value - [.5,0,0,.5,115,127][index]) < 1e-9));
  assert.equal(context.globalAlpha, .5);
  overlay.draw(context, view, {x:5,z:7}, [{...layer(),visible:false}]);
  assert.equal(calls.length, 2);
  overlay.dispose();
  assert.equal(images[0].src, '');
  assert.equal(images[0].onload, null);
  assert.deepEqual(errors, []);
});

test('refuses images whose dimensions no longer match saved control points', () => {
  const errors = [], image = {naturalWidth:101,naturalHeight:100};
  const overlay = createImageryOverlay({redraw() {}, onError: error => errors.push(error), createImage: () => image});
  const context = {save() { throw Error('must not draw'); }};
  const view = {x:0,z:0,width:200,height:200,metresPerPixel:1};
  overlay.draw(context, view, {x:0,z:0}, [layer()]);
  image.onload(); overlay.draw(context, view, {x:0,z:0}, [layer()]);
  assert.match(errors[0], /dimensions changed/);
  overlay.dispose();
});

test('renders a matching embedded GeoTIFF extent and refuses changed georeferencing', async () => {
  const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = () => 'blob:imagery';
  URL.revokeObjectURL = () => {};
  try {
    const image = {naturalWidth:100,naturalHeight:100}, errors = [], calls = [];
    const metadata = {projectedCrs:'EPSG:26917',bounds:[1,2,3,4],orientation:'north-up'};
    const overlay = createImageryOverlay({redraw() {}, onError:value => errors.push(value), createImage:() => image, loadGeoTiff:async () => ({blob:new Blob(['image']),metadata})});
    const source = {...layer(),path:'/Notebook/image.tif',sourceGeoreference:{...metadata,method:'embedded'}};
    const context = {save() {}, restore() {}, transform() {}, drawImage:() => calls.push('draw')};
    const view = {x:0,z:0,width:200,height:200,metresPerPixel:1};
    overlay.draw(context, view, {x:0,z:0}, [source]);
    await Promise.resolve(); image.onload();
    overlay.draw(context, view, {x:0,z:0}, [source]);
    assert.equal(calls.length, 1);
    overlay.draw(context, view, {x:0,z:0}, [{...source,sourceGeoreference:{...source.sourceGeoreference,bounds:[0,2,3,4]}}]);
    assert.equal(calls.length, 1);
    assert.match(errors[0], /georeferencing changed/);
    overlay.dispose();
  } finally { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; }
});

test('serializes layer image loads and releases a pending request', () => {
  const images = [];
  const overlay = createImageryOverlay({redraw() {}, createImage:() => {const image = {naturalWidth:100,naturalHeight:100}; images.push(image); return image;}});
  const view = {x:0,z:0,width:200,height:200,metresPerPixel:1};
  const context = {save() {}, restore() {}, transform() {}, drawImage() {}};
  const first = layer(), second = {...layer(),id:'b',path:'/Notebook/second.png'};
  overlay.draw(context, view, {x:0,z:0}, [first, second]);
  assert.equal(images.length, 1);
  images[0].onload();
  assert.equal(images.length, 2);
  overlay.dispose();
  assert.equal(images[1].src, '');
  assert.equal(images[1].onload, null);
});

test('explicit refresh releases a failed image and permits a new load', () => {
  const images = [], errors = [];
  const overlay = createImageryOverlay({redraw() {},onError:error => errors.push(error),createImage:() => {const image = {naturalWidth:100,naturalHeight:100}; images.push(image); return image;}});
  const view = {x:0,z:0,width:200,height:200,metresPerPixel:1};
  const context = {save() {},restore() {},transform() {},drawImage() {}};
  overlay.draw(context,view,{x:0,z:0},[layer()]);
  images[0].onerror();
  assert.match(errors[0], /Could not load/);
  overlay.retry();
  overlay.draw(context,view,{x:0,z:0},[layer()]);
  assert.equal(images.length, 2);
  images[1].onload();
  overlay.draw(context,view,{x:0,z:0},[layer()]);
  overlay.dispose();
});
