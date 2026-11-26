// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryGeoTiffSource.test.mjs
// This test exercises authenticated-range-style RGB GeoTIFF reads and temporary canvas conversion with a controlled local response.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { createGeoTiffImageBlob } from './ImageryGeoTiffSource.mjs';
import { projectedImageControlPoints } from './ImageryProjectedRegistration.mjs';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';
import { createImageryLayer } from './ImageryModel.mjs';
import { createImageryOverlay } from './ImageryOverlay.mjs';
import { validateWorldMap } from './Definition.mjs';

test('reads a bounded local GeoTIFF and creates a temporary PNG preview', async () => {
  const bytes = new Uint8Array(writeArrayBuffer(new Uint8Array([255,0,0,0,255,0,0,0,255,255,255,255]), {width:2,height:2,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1}));
  const oldFetch = globalThis.fetch, oldDocument = globalThis.document;
  let pixels, requests = 0;
  globalThis.fetch = async (path, options) => {
    assert.equal(path, '/Notebook/photo.tif');
    assert.equal(options.credentials, 'same-origin');
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(options.headers.Range);
    const start = Number(first), end = Math.min(Number(last), bytes.length - 1);
    requests++;
    return new Response(bytes.slice(start, end + 1), {status:206,headers:{'content-range':`bytes ${start}-${end}/${bytes.length}`,'etag':'W/"stable"'}});
  };
  globalThis.document = {createElement() { return {
    getContext() { return {createImageData:(width, height) => ({data:new Uint8ClampedArray(width * height * 4)}),putImageData:value => {pixels = value.data;}}; },
    toBlob(callback) { callback(new Blob(['synthetic'], {type:'image/png'})); }
  }; }};
  try {
    const result = await createGeoTiffImageBlob('/Notebook/photo.tif', new AbortController().signal);
    assert.equal(result.blob.type, 'image/png');
    assert.deepEqual(result.metadata.bounds, [410000,4010998,410002,4011000]);
    assert.deepEqual(Array.from(pixels.slice(0, 4)), [255,0,0,255]);
    assert.ok(requests > 0);
    const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
    const controls = projectedImageControlPoints(frame, result.metadata.projectedCrs, result.metadata.bounds, 2, 2);
    const sourceGeoreference = {projectedCrs:result.metadata.projectedCrs,bounds:result.metadata.bounds,orientation:'north-up',method:'embedded'};
    const layer = createImageryLayer({id:'geotiff',path:'/Notebook/photo.tif',width:2,height:2,controls,sourceGeoreference});
    const saved = validateWorldMap(JSON.parse(JSON.stringify({version:1,operations:[],biomes:[],wildlife:[],imageryLayers:[layer]})));
    const previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL, image = {naturalWidth:2,naturalHeight:2}, transforms = [];
    URL.createObjectURL = () => 'blob:test'; URL.revokeObjectURL = () => {};
    try {
      const overlay = createImageryOverlay({redraw() {},createImage:() => image,loadGeoTiff:async () => result});
      const context = {save() {},restore() {},transform:(...values) => transforms.push(values),drawImage() {}};
      overlay.draw(context,{x:1,z:1,width:2,height:2,metresPerPixel:1},{x:0,z:0},saved.imageryLayers);
      await Promise.resolve(); image.onload();
      overlay.draw(context,{x:1,z:1,width:2,height:2,metresPerPixel:1},{x:0,z:0},saved.imageryLayers);
      transforms[0].forEach((value,index) => assert.ok(Math.abs(value - [1,0,0,1,0,0][index]) < 1e-9));
      overlay.dispose();
    } finally { URL.createObjectURL = previousCreate; URL.revokeObjectURL = previousRevoke; }
  } finally { globalThis.fetch = oldFetch; globalThis.document = oldDocument; }
});
