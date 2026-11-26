// Nodevision/scripts/benchmark-geospatial-overlay.mjs
// Measure synthetic RGB GeoTIFF decode and declared-frame LAS sample mapping without file I/O, browser rendering or physical presentation.
import { performance } from 'node:perf_hooks';
import { fromArrayBuffer, writeArrayBuffer } from '../ApplicationSystem/public/vendor/geographic/reader.mjs';
import { decodeImageryGeoTiff } from '../ApplicationSystem/public/MetaWorld/WorldMap/ImageryGeoTiff.mjs';
import { createTerrainFrame } from '../ApplicationSystem/public/MetaWorld/Geographic/TerrainFrame.mjs';
import { mapPointSample } from '../ApplicationSystem/public/MetaWorld/WorldMap/PointOverlayData.mjs';

const width = 512, rgb = Uint8Array.from({length:width * width * 3}, (_, i) => i % 256);
const source = writeArrayBuffer(rgb, {width,height:width,ModelPixelScale:[1,1,0],ModelTiepoint:[0,0,0,410000,4011000,0],GTModelTypeGeoKey:1,ProjectedCSTypeGeoKey:26917,GeographicTypeGeoKey:4269,GTRasterTypeGeoKey:1});
const image = await (await fromArrayBuffer(source)).getImage();
const decodeStart = performance.now();
const decoded = await decodeImageryGeoTiff(image);
const decodeMs = performance.now() - decodeStart;
const count = 100000, coordinates = new Float64Array(count * 3);
for (let i = 0; i < count; i++) {
  coordinates[i * 3] = 410000 + i % 500;
  coordinates[i * 3 + 1] = 4011000 - Math.floor(i / 500);
}
const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
const mapStart = performance.now();
const mapped = mapPointSample({count,coordinates}, frame, 'EPSG:26917');
const mapMs = performance.now() - mapStart;
if (decoded.rgba.length !== width * width * 4 || mapped.count !== 10000) throw Error('Invalid overlay benchmark result.');
console.log(JSON.stringify({endpoint:'synthetic in-memory RGB GeoTIFF decode and horizontal point mapping; excludes file I/O and browser rendering',width,sourceBytes:source.byteLength,rgbaBytes:decoded.rgba.byteLength,decodeMs,sourcePoints:count,mapPoints:mapped.count,mapMs,observedRssBytes:process.memoryUsage().rss}));
