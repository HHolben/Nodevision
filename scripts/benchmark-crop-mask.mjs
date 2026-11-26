// Nodevision/scripts/benchmark-crop-mask.mjs
// Compare equivalent synthetic crop-mask kernels only; this does not measure a complete terrain import or justify changing its memory guard.
import { performance } from 'node:perf_hooks';

function original(width) {
  const mask = new Uint8Array(width * width);
  for (let y = 0; y < width - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      for (const index of [y * width + x,y * width + x + 1,(y + 1) * width + x,(y + 1) * width + x + 1]) mask[index] = 1;
    }
  }
  return mask;
}
function filled(width) {
  const mask = new Uint8Array(width * width);
  for (let y = 0; y < width - 1; y++) {
    mask.fill(1, y * width, (y + 1) * width);
    mask.fill(1, (y + 1) * width, (y + 2) * width);
  }
  return mask;
}
const width = 1024, results = [];
for (const [method, fn] of [['original',original],['filled',filled]]) {
  const samples = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now(), mask = fn(width);
    samples.push(performance.now() - start);
    if (mask.some(value => value !== 1)) throw Error('Crop-mask kernel produced incorrect support.');
  }
  results.push({method,samples});
}
console.log(JSON.stringify({endpoint:'synthetic full-rectangle mask kernel; excludes polygon clipping, importer and I/O',width,results}));
