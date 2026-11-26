// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryImageLoader.test.mjs
// This test checks local image loader ownership, stale callbacks and dimension limits without claiming real browser decoding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageryImageLoader } from './ImageryImageLoader.mjs';

test('ignores replaced and disposed loads and releases their image references', () => {
  const images = [], ready = [], errors = [];
  const loader = createImageryImageLoader({createImage:() => { const image = {naturalWidth:100,naturalHeight:100}; images.push(image); return image; }, onReady:image => ready.push(image), onError:error => errors.push(error)});
  loader.load('/Notebook/one.png');
  const late = images[0].onload;
  loader.load('/Notebook/two.png');
  late();
  assert.equal(ready.length, 0);
  assert.equal(images[0].src, '');
  images[1].onload();
  assert.deepEqual(ready, [images[1]]);
  const afterDispose = images[1].onload;
  loader.dispose();
  afterDispose();
  assert.equal(ready.length, 1);
  assert.equal(images[1].src, '');
  assert.deepEqual(errors, []);
});

test('rejects a decoded image beyond the pixel budget', () => {
  const image = {naturalWidth:4096,naturalHeight:4096}, errors = [];
  const loader = createImageryImageLoader({createImage:() => image, onReady:() => assert.fail(), onError:error => errors.push(error)});
  loader.load('/Notebook/large.png');
  image.onload();
  assert.match(errors[0], /4-megapixel/);
  assert.equal(image.src, '');
  loader.dispose();
});

test('cancels a pending GeoTIFF decode without creating a stale image or object URL', async () => {
  let resolve, created = false, signal;
  const loader = createImageryImageLoader({
    createImage:() => {created = true; return {};}, onReady:() => assert.fail(), onError:() => assert.fail(),
    loadGeoTiff:(_, value) => {signal = value; return new Promise(done => {resolve = done;});}
  });
  const pending = loader.load('/Notebook/image.tif');
  loader.dispose();
  assert.equal(signal.aborted, true);
  resolve({blob:new Blob(['fake']),metadata:{}});
  await pending;
  assert.equal(created, false);
});
