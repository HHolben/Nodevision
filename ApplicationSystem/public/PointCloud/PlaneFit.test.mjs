// Nodevision/ApplicationSystem/public/PointCloud/PlaneFit.test.mjs
// This test verifies unconstrained sampled-point plane fitting, residuals, local precision and rejection of degenerate measurements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitPointPlane } from './PlaneFit.mjs';

function sample(fn, offset = [0,0,0]) {
  const values = [];
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    const p = fn(x, y); values.push(...p.map((value, axis) => value + offset[axis]));
  }
  return {count: values.length / 3, coordinates: Float64Array.from(values)};
}
function parallel(a, b) { return Math.abs(a.reduce((sum, value, axis) => sum + value * b[axis], 0)); }

test('fits horizontal, vertical and oblique planes at large offsets', () => {
  const cases = [
    [sample((x,y) => [x,y,2]), [0,0,1]],
    [sample((x,y) => [3,x,y]), [1,0,0]],
    [sample((x,y) => [x,y,2*x-3*y], [500000,4000000,100]), [-2/Math.sqrt(14),3/Math.sqrt(14),1/Math.sqrt(14)]],
  ];
  for (const [points, expected] of cases) {
    const original = points.coordinates.slice();
    const result = fitPointPlane(points);
    assert.ok(parallel(result.normal, expected) > .99999999);
    assert.ok(result.rms < 1e-7);
    assert.equal(result.corners.length, 4);
    assert.deepEqual(points.coordinates, original);
  }
});

test('reports orthogonal residuals for noisy and outlier samples', () => {
  const points = sample((x,y) => [x,y,(x+y)%2 ? .02 : -.02]);
  const noisy = fitPointPlane(points);
  assert.ok(noisy.rms > .01 && noisy.rms < .03);
  points.coordinates[2] = 2;
  const outlier = fitPointPlane(points);
  assert.ok(outlier.maximum > .5);
  assert.ok(outlier.rms > noisy.rms);
});

test('rejects insufficient, collinear, coincident and nonfinite measurements', () => {
  for (const points of [
    {count: 2, coordinates: new Float64Array(6)},
    {count: 3, coordinates: Float64Array.from([0,0,0,1,1,1,2,2,2])},
    {count: 3, coordinates: new Float64Array(9)},
    {count: 3, coordinates: Float64Array.from([0,0,0,1,0,0,0,1,NaN])},
  ]) assert.throws(() => fitPointPlane(points));
});


test('intersecting surfaces produce residual error instead of an assumed perfect plane', () => {
  const a = sample((x,y) => [x,y,0]), b = sample((x,y) => [0,x,y]);
  const coordinates = new Float64Array(a.coordinates.length + b.coordinates.length);
  coordinates.set(a.coordinates); coordinates.set(b.coordinates, a.coordinates.length);
  const result = fitPointPlane({count: a.count + b.count, coordinates});
  assert.ok(result.rms > .5);
  assert.ok(result.maximum > 1);
});
