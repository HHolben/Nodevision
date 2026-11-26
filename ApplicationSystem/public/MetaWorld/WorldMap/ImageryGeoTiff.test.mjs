// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryGeoTiff.test.mjs
// This test checks bounded synthetic RGB GeoTIFF decoding, projected metadata and fail-closed format validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { imageryGeoTiffMetadata, decodeImageryGeoTiff } from './ImageryGeoTiff.mjs';

async function fixture(options = {}) {
  const rgb = new Uint8Array([255,0,0,0,255,0,0,0,255,255,255,255]);
  const bytes = writeArrayBuffer(rgb, {width:2,height:2,ModelPixelScale:[2,3,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1,...options});
  return (await fromArrayBuffer(bytes)).getImage();
}

test('decodes RGB pixels and preserves north-up projected outer bounds', async () => {
  const result = await decodeImageryGeoTiff(await fixture());
  assert.deepEqual(result.metadata.bounds, [410000,4010994,410004,4011000]);
  assert.equal(result.metadata.projectedCrs, 'EPSG:26917');
  assert.deepEqual(Array.from(result.rgba), [255,0,0,255,0,255,0,255,0,0,255,255,255,255,255,255]);
});

test('rejects unsupported projected CRS, contradictory datum and point sampling', async () => {
  for (const options of [{ProjectedCSTypeGeoKey:6350},{GeographicTypeGeoKey:4326},{GTRasterTypeGeoKey:2},{SampleFormat:[3,3,3]},{GDAL_NODATA:'0'}]) {
    const image = await fixture(options);
    assert.throws(() => imageryGeoTiffMetadata(image));
  }
});


test('rejects a single-band elevation GeoTIFF as color imagery', async () => {
  const bytes = writeArrayBuffer(new Float32Array([1,2,3,4]), {width:2,height:2,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1});
  const image = await (await fromArrayBuffer(bytes)).getImage();
  assert.throws(() => imageryGeoTiffMetadata(image), /three-band RGB/);
});
