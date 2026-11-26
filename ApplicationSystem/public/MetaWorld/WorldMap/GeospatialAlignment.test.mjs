// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/GeospatialAlignment.test.mjs
// This test aligns a synthetic explicitly declared LAS sample and RGB GeoTIFF in the same NAD83 terrain-local frame without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromArrayBuffer, writeArrayBuffer } from '../../vendor/geographic/reader.mjs';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';
import { loadLasSample } from '../../PointCloud/LasSample.mjs';
import { imageryGeoTiffMetadata } from './ImageryGeoTiff.mjs';
import { projectedImageControlPoints } from './ImageryProjectedRegistration.mjs';
import { mapPointSample } from './PointOverlayData.mjs';

test('declared LAS XY and matching GeoTIFF pixels share the same local terrain frame', async () => {
  const raster = writeArrayBuffer(new Uint8Array(12), {width:2,height:2,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1});
  const image = await (await fromArrayBuffer(raster)).getImage(), metadata = imageryGeoTiffMetadata(image);
  const bytes = new Uint8Array(227 + 2 * 20), header = new DataView(bytes.buffer);
  bytes.set([76,65,83,70]);
  header.setUint8(24,1); header.setUint8(25,2);
  header.setUint16(94,227,true); header.setUint32(96,227,true);
  header.setUint16(105,20,true); header.setUint32(107,2,true);
  for (const offset of [131,139,147]) header.setFloat64(offset,.01,true);
  header.setFloat64(155,410000,true); header.setFloat64(163,4011000,true);
  for (const [offset,value] of [[179,410001.5],[187,410000.5],[195,4010999.5],[203,4010998.5]]) header.setFloat64(offset,value,true);
  for (const [index, x, y] of [[0,50,-50],[1,150,-150]]) {
    header.setInt32(227 + index * 20,x,true);
    header.setInt32(231 + index * 20,y,true);
  }
  const fetchFile = async () => new Response(bytes,{status:206,headers:{'content-range':`bytes 0-${bytes.length - 1}/${bytes.length}`}});
  const sample = await loadLasSample('/Notebook/synthetic.las', undefined, fetchFile);
  const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
  const controls = projectedImageControlPoints(frame, metadata.projectedCrs, metadata.bounds, 2, 2);
  assert.deepEqual(controls.map(control => control.target), [[0,0],[2,0],[0,2],[2,2]]);
  assert.deepEqual(Array.from(mapPointSample(sample.points,frame,'EPSG:26917').positions), [.5,.5,1.5,1.5]);
  assert.equal(sample.header.crs, 'unknown');
});
