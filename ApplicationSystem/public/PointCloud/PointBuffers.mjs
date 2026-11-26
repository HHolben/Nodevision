// Nodevision/ApplicationSystem/public/PointCloud/PointBuffers.mjs
// This module prepares local rendering coordinates and point colors from a bounded point sample while preserving the original source arrays.

export function createPointBuffers(points, mode = 'height') {
  const {count, coordinates, intensity, classification, rgb} = points;
  if (!Number.isInteger(count) || count < 1 || coordinates.length !== count * 3) throw Error('No valid points to display.');
  if (!['height', 'intensity', 'classification', 'rgb'].includes(mode) || (mode === 'rgb' && !rgb) || (mode === 'intensity' && !intensity) || (mode === 'classification' && !classification)) throw Error('Point color mode is unavailable.');
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = coordinates[i * 3 + axis];
      if (!Number.isFinite(value)) throw Error('Invalid point coordinate.');
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  const origin = min.map((value, axis) => value + (max[axis] - value) / 2);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let lowIntensity = Infinity;
  let highIntensity = -Infinity;
  for (const value of intensity || []) {
    lowIntensity = Math.min(lowIntensity, value);
    highIntensity = Math.max(highIntensity, value);
  }
  // LAS uses X/Y horizontally and Z vertically; local rendering uses east/up/south axes.
  for (let i = 0; i < count; i++) {
    const index = i * 3;
    positions[index] = coordinates[index] - origin[0];
    positions[index + 1] = coordinates[index + 2] - origin[2];
    positions[index + 2] = origin[1] - coordinates[index + 1];
    if (mode === 'rgb') {
      for (let channel = 0; channel < 3; channel++) colors[index + channel] = rgb[index + channel] / 65535;
    } else if (mode === 'classification') {
      const code = classification[i];
      colors[index] = ((code * 97) % 192 + 64) / 255;
      colors[index + 1] = ((code * 53) % 192 + 64) / 255;
      colors[index + 2] = ((code * 137) % 192 + 64) / 255;
    } else {
      const value = mode === 'intensity' ? intensity[i] : coordinates[index + 2];
      const low = mode === 'intensity' ? lowIntensity : min[2];
      const high = mode === 'intensity' ? highIntensity : max[2];
      const t = high === low ? 0.5 : (value - low) / (high - low);
      colors[index] = t;
      colors[index + 1] = mode === 'intensity' ? t : 0.35 + 0.5 * (1 - Math.abs(2 * t - 1));
      colors[index + 2] = mode === 'intensity' ? t : 1 - t;
    }
  }
  if (positions.some(value => !Number.isFinite(value))) throw Error('Point extent exceeds rendering limits.');
  return {origin, min, max, positions, colors};
}
