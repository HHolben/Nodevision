// Nodevision/scripts/benchmark-affine-registration.mjs
// This benchmark measures the existing affine registration fit on deterministic synthetic control points without measuring UI or image rendering.
import { performance } from 'node:perf_hooks';
import { fitAffineRegistration } from '../ApplicationSystem/public/MetaWorld/Geographic/AffineRegistration.mjs';

const cases = [];
for (const count of [10, 100, 1000]) {
  const controls = Array.from({length: count}, (_, index) => {
    const x = index % 31;
    const y = Math.floor(index / 31) + (index % 3) * .25;
    return {source: [x, y], target: [600000 + 2 * x - y, 4000000 + x + 3 * y]};
  });
  const durations = [];
  for (let iteration = 0; iteration < 12; iteration++) {
    const start = performance.now();
    const fit = fitAffineRegistration(controls);
    const duration = performance.now() - start;
    if (fit.rms > 1e-7 || Math.abs(fit.matrix[0][0] - 2) > 1e-8) throw Error('Affine fit failed its accuracy assertion.');
    if (iteration >= 2) durations.push(duration);
  }
  cases.push({count, durations});
}
console.log(JSON.stringify({endpoint: 'synthetic affine fit; excludes image I/O, UI and rendering', cases}));
