// Nodevision/ApplicationSystem/public/PointCloud/PointFilter.mjs
// This module derives bounded classification and spatial subsets from an existing point sample while preserving source indices and leaving original typed arrays unchanged.

export function subsetPointIndices(points, selected) {
  const count = selected.length;
  if (!count) throw Error('No sampled points match the selection.');
  const result = {...points, count, sourceIndices: new Float64Array(count)};
  for (const [name, width] of [['coordinates', 3], ['intensity', 1], ['classification', 1], ['returns', 1], ['returnCounts', 1], ['rgb', 3], ['normals', 3]]) {
    const source = points[name];
    if (!source) continue;
    const target = new source.constructor(count * width);
    for (let i = 0; i < count; i++) {
      for (let channel = 0; channel < width; channel++) target[i * width + channel] = source[selected[i] * width + channel];
    }
    result[name] = target;
  }
  for (let i = 0; i < count; i++) result.sourceIndices[i] = points.sourceIndices ? points.sourceIndices[selected[i]] : (points.start || 0) + selected[i];
  return result;
}

export function filterPointsByClassification(points, classification) {
  if (!points.classification || !Number.isInteger(classification) || classification < 0 || classification > 255) throw Error('Classification is unavailable.');
  const selected = new Uint32Array(points.count);
  let count = 0;
  for (let i = 0; i < points.count; i++) if (points.classification[i] === classification) selected[count++] = i;
  return subsetPointIndices(points, selected.subarray(0, count));
}

export function filterPointsByBounds(points, bounds) {
  if (!Array.isArray(bounds) || bounds.length !== 6 || !bounds.every(Number.isFinite) || bounds.some((value, i) => i < 3 && value > bounds[i + 3])) throw Error('Enter finite minimum and maximum XYZ bounds.');
  const selected = new Uint32Array(points.count);
  let count = 0;
  for (let i = 0; i < points.count; i++) {
    const offset = i * 3;
    const x = points.coordinates[offset], y = points.coordinates[offset + 1], z = points.coordinates[offset + 2];
    if (x >= bounds[0] && y >= bounds[1] && z >= bounds[2] && x <= bounds[3] && y <= bounds[4] && z <= bounds[5]) selected[count++] = i;
  }
  return subsetPointIndices(points, selected.subarray(0, count));
}
