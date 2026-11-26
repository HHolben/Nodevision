// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/AffineRegistration.test.mjs
// This test checks affine control-point fitting, residuals and rejection of insufficient or degenerate point sets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitAffineRegistration } from './AffineRegistration.mjs';

const control = (x, y, noise = 0) => ({source: [x, y], target: [600000 + 2 * x - y + noise, 4000000 + x + 3 * y]});
test('fits affine registration at large projected offsets and reports residuals', () => {
  const fit = fitAffineRegistration([control(0, 0), control(10, 0), control(0, 10), control(10, 10)]);
  assert.ok(Math.abs(fit.matrix[0][0] - 2) < 1e-10);
  assert.ok(Math.abs(fit.matrix[0][1] + 1) < 1e-10);
  assert.ok(Math.abs(fit.matrix[1][0] - 1) < 1e-10);
  assert.ok(Math.abs(fit.matrix[1][1] - 3) < 1e-10);
  assert.ok(fit.rms < 1e-8);
  const noisy = fitAffineRegistration([control(0, 0), control(10, 0), control(0, 10), control(10, 10, 1)]);
  assert.ok(noisy.rms > 0);
});
test('rejects insufficient, collinear and collapsed target controls', () => {
  assert.throws(() => fitAffineRegistration([control(0, 0), control(1, 1)]));
  assert.throws(() => fitAffineRegistration([control(0, 0), control(1, 1), control(2, 2)]), /collinear/);
  assert.throws(() => fitAffineRegistration([{source: [0, 0], target: [0, 0]}, {source: [1, 0], target: [1, 0]}, {source: [0, 1], target: [2, 0]}]), /degenerate/);
});
