// Nodevision/scripts/performance-adapters.mjs
// Declare the shared performance adapters and their measurement boundaries for both supported runners.
import { pathToFileURL } from 'node:url';

export const adapters = {
  waveform: {script: 'scripts/benchmark-waveform-reduction.mjs', endpoint: 'synchronous waveform reduction; excludes browser and file opening'},
  midi: {script: 'scripts/benchmark-midi-index.mjs', endpoint: 'synchronous MIDI model parsing, indexing and history; excludes browser'},
  csv: {script: 'scripts/csv-latency-benchmark.mjs', endpoint: 'synchronous CSV model and history; excludes browser'},
  affine: {script: 'scripts/benchmark-affine-registration.mjs', endpoint: 'synthetic affine control-point fitting; excludes image I/O and rendering'},
  pointcloud: {script: 'scripts/point-cloud-benchmark.mjs', endpoint: 'synthetic bounded LAS prefix decoding and CPU buffer construction; excludes file I/O and rendering'},
  lassampling: {script: 'scripts/benchmark-las-sampling.mjs', endpoint: 'in-memory LAS sampling, ordering and CPU buffers; excludes file I/O, GPU and browser'},
  pointplane: {script: 'scripts/benchmark-point-plane.mjs', endpoint: 'in-memory sampled-point region selection, voxel reduction and orthogonal plane fit; excludes I/O and browser'},
  lasstream: {script: 'scripts/benchmark-las-stream.mjs', endpoint: 'in-memory LAS full stream and prefix sampling; excludes file I/O and browser'},
  tennessee: {script: 'scripts/benchmark-tennessee-terrain.mjs', endpoint: 'synthetic NAD83 terrain crop and sampling; excludes file I/O and browser'},
  cropmask: {script: 'scripts/benchmark-crop-mask.mjs', endpoint: 'synthetic crop-mask kernel comparison; excludes clipping and I/O'},
  overlay: {script: 'scripts/benchmark-geospatial-overlay.mjs', endpoint: 'synthetic RGB GeoTIFF decode and point mapping; excludes I/O and browser'},
  geographic: {script: 'scripts/geographic-benchmark.mjs', endpoint: 'synchronous synthetic GeoTIFF decode, preparation and terrain chunks'}
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, adapter] of Object.entries(adapters)) console.log(`${name}\t${adapter.script}`);
}
