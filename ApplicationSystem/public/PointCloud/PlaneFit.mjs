// Nodevision/ApplicationSystem/public/PointCloud/PlaneFit.mjs
// This module fits an unconstrained orthogonal least-squares plane and finite rectangular boundary to sampled source coordinates without modifying measurements.

import { symmetricEigen3 } from './PlaneEigen.mjs';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = value => { const length = Math.hypot(...value); return value.map(component => component / length); };

export function fitPointPlane(points) {
  const {count, coordinates} = points || {};
  if (!Number.isInteger(count) || count < 3 || count > 100000 || coordinates?.length !== count * 3) throw Error('Select between 3 and 100,000 sampled points.');
  const origin = [0, 0, 0];
  // Incremental mean reduces loss from summing large projected offsets.
  for (let i = 0; i < count; i++) for (let axis = 0; axis < 3; axis++) {
    const value = coordinates[i * 3 + axis];
    if (!Number.isFinite(value)) throw Error('Point coordinates must be finite.');
    origin[axis] += (value - origin[axis]) / (i + 1);
  }
  const covariance = [[0,0,0],[0,0,0],[0,0,0]];
  for (let i = 0; i < count; i++) {
    const x = coordinates[i * 3] - origin[0], y = coordinates[i * 3 + 1] - origin[1], z = coordinates[i * 3 + 2] - origin[2];
    covariance[0][0] += x * x / count;
    covariance[0][1] += x * y / count;
    covariance[0][2] += x * z / count;
    covariance[1][1] += y * y / count;
    covariance[1][2] += y * z / count;
    covariance[2][2] += z * z / count;
  }
  for (let row = 0; row < 3; row++) for (let col = row + 1; col < 3; col++) covariance[col][row] = covariance[row][col];
  if (!covariance.flat().every(Number.isFinite)) throw Error('Point spread exceeds numeric limits.');
  const eigen = symmetricEigen3(covariance);
  if (eigen[2].value <= 0 || eigen[1].value <= Math.max(eigen[2].value * 1e-12, 1e-24)) throw Error('Points are coincident or collinear.');
  let normal = normalize(eigen[0].vector);
  const dominant = normal.reduce((best, value, index) => Math.abs(value) > Math.abs(normal[best]) ? index : best, 0);
  if (normal[dominant] < 0) normal = normal.map(value => -value);
  const basis = Math.abs(normal[2]) < .9 ? [0, 0, 1] : [0, 1, 0];
  const u = normalize(cross(basis, normal)), v = cross(normal, u);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, absolute = 0, square = 0, maximum = 0;
  for (let i = 0; i < count; i++) {
    const dx = coordinates[i * 3] - origin[0], dy = coordinates[i * 3 + 1] - origin[1], dz = coordinates[i * 3 + 2] - origin[2];
    const x = dx * u[0] + dy * u[1] + dz * u[2];
    const y = dx * v[0] + dy * v[1] + dz * v[2];
    const residual = Math.abs(dx * normal[0] + dy * normal[1] + dz * normal[2]);
    minU = Math.min(minU, x); maxU = Math.max(maxU, x); minV = Math.min(minV, y); maxV = Math.max(maxV, y);
    absolute += residual / count; square += residual * residual / count; maximum = Math.max(maximum, residual);
  }
  const corners = [[minU,minV],[maxU,minV],[maxU,maxV],[minU,maxV]].map(([x,y]) => origin.map((value, axis) => value + u[axis] * x + v[axis] * y));
  if (![...origin, ...normal, absolute, square, maximum, ...corners.flat()].every(Number.isFinite)) throw Error('Plane calculation exceeds numeric limits.');
  return {origin, normal, count, meanAbsolute: absolute, rms: Math.sqrt(square), maximum, corners};
}
