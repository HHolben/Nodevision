// Nodevision/scripts/benchmark-tennessee-terrain.mjs
// Measure a synthetic NAD83 UTM 17N elevation crop, recipe construction and terrain sampling without implying real dataset or browser performance.
import { performance } from 'node:perf_hooks';
import { fromArrayBuffer, writeArrayBuffer } from '../ApplicationSystem/public/vendor/geographic/reader.mjs';
import { rasterMetadata } from '../ApplicationSystem/public/MetaWorld/Geographic/RasterMetadata.mjs';
import { importCrop } from '../ApplicationSystem/public/MetaWorld/Geographic/WindowImport.mjs';
import { finishRecipe } from '../ApplicationSystem/public/MetaWorld/Geographic/RecipeV2.mjs';
import { createGeographicTerrain } from '../ApplicationSystem/public/MetaWorld/Geographic/Terrain.mjs';
const width = 128, values = Float32Array.from({length: width * width}, (_, i) => 100 + (i % width) / 16);
const bytes = writeArrayBuffer(values, {width, height: width, ModelPixelScale: [1,1,0], ModelTiepoint: [0,0,0,410000,4011000,0], GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 26917, GeographicTypeGeoKey: 4269, GTRasterTypeGeoKey: 1});
const image = await (await fromArrayBuffer(bytes)).getImage();
const source = {image, asset: async () => ({path: '/Notebook/synthetic.tif', sha256: 'a'.repeat(64)}), stats: () => ({})};
const metadata = rasterMetadata(image), settings = {crop: metadata.bounds, fitCoverage: true, horizontalScale: 1, verticalExaggeration: 1};
const start = performance.now();
const recipe = finishRecipe(await importCrop(source, settings), settings);
const importMs = performance.now() - start;
const sampleStart = performance.now();
const terrain = createGeographicTerrain({geographic: recipe, size: recipe.size, generator: {seed: 1}});
const sample = terrain.terrainSampler.sample(40, 40), sampleMs = performance.now() - sampleStart;
if (recipe.version !== 3 || !sample.covered) throw Error('Invalid NAD83 terrain benchmark result.');
console.log(JSON.stringify({endpoint: 'synthetic in-memory NAD83 UTM 17N crop, recipe and terrain sample; excludes file I/O and browser', width, importMs, sampleMs, savedBytes: recipe.savedBytes, observedRssBytes: process.memoryUsage().rss}));
