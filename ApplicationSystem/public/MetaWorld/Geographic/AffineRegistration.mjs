// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/AffineRegistration.mjs
// This module fits a bounded two-dimensional affine registration and reports control-point residuals without changing source imagery.

export function fitAffineRegistration(controls) {
  // Center coordinates before fitting so large projected offsets do not dominate the calculation.
  if (!Array.isArray(controls) || controls.length < 3 || controls.length > 10000) throw Error('Provide 3 to 10000 control points.');
  for (const control of controls) {
    if (![control?.source, control?.target].every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
      throw Error('Control points must contain finite source and target coordinates.');
    }
  }
  const average = key => [0, 1].map(axis => controls.reduce((sum, point) => sum + point[key][axis] / controls.length, 0));
  const sourceOrigin = average('source');
  const targetOrigin = average('target');
  let xx = 0, xy = 0, yy = 0;
  const crossX = [0, 0], crossY = [0, 0];
  for (const {source, target} of controls) {
    const x = source[0] - sourceOrigin[0];
    const y = source[1] - sourceOrigin[1];
    xx += x * x;
    xy += x * y;
    yy += y * y;
    for (let axis = 0; axis < 2; axis++) {
      const value = target[axis] - targetOrigin[axis];
      crossX[axis] += x * value;
      crossY[axis] += y * value;
    }
  }
  const determinant = xx * yy - xy * xy;
  if (!Number.isFinite(determinant) || determinant <= 1e-12 * (xx + yy) ** 2) throw Error('Source control points are collinear or poorly conditioned.');
  const matrix = [0, 1].map(axis => [
    (crossX[axis] * yy - crossY[axis] * xy) / determinant,
    (crossY[axis] * xx - crossX[axis] * xy) / determinant
  ]);
  const mappedArea = matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
  const scale = matrix.flat().reduce((sum, value) => sum + value * value, 0);
  if (!Number.isFinite(mappedArea) || Math.abs(mappedArea) <= 1e-12 * scale) throw Error('Target control points produce a degenerate transformation.');

  // Residuals use target coordinate units and expose disagreement among redundant points.
  const transform = source => matrix.map((row, axis) => targetOrigin[axis] + row[0] * (source[0] - sourceOrigin[0]) + row[1] * (source[1] - sourceOrigin[1]));
  const residuals = controls.map(({source, target}) => {
    const result = transform(source);
    return Math.hypot(result[0] - target[0], result[1] - target[1]);
  });
  const rms = Math.sqrt(residuals.reduce((sum, value) => sum + value * value, 0) / residuals.length);
  if (!Number.isFinite(rms)) throw Error('Control-point fit exceeded numeric limits.');
  return {sourceOrigin, targetOrigin, matrix, residuals, rms};
}
