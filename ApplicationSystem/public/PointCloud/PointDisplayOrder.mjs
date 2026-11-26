// Nodevision/ApplicationSystem/public/PointCloud/PointDisplayOrder.mjs
// This module arranges sampled points in a breadth-first index order so bounded draw ranges retain coverage of the sampled record sequence and preserve source identities.

export function orderPointsForDensity(points) {
  const count = points.count;
  if (count < 3) return points;
  const order = new Uint32Array(count);
  const starts = new Uint32Array(count * 2);
  const ends = new Uint32Array(count * 2);
  let length = 0, head = 0, tail = 0;
  order[length++] = 0;
  order[length++] = count - 1;
  starts[tail] = 0;
  ends[tail++] = count - 1;
  while (head < tail) {
    const start = starts[head], end = ends[head++];
    if (end - start < 2) continue;
    const middle = Math.floor((start + end) / 2);
    order[length++] = middle;
    starts[tail] = start; ends[tail++] = middle;
    starts[tail] = middle; ends[tail++] = end;
  }
  const result = {...points, sourceIndices: new Float64Array(count)};
  for (const [name, width] of [['coordinates', 3], ['intensity', 1], ['classification', 1], ['returns', 1], ['returnCounts', 1], ['rgb', 3], ['normals', 3]]) {
    const source = points[name];
    if (!source) continue;
    const target = new source.constructor(source.length);
    for (let i = 0; i < count; i++) {
      for (let channel = 0; channel < width; channel++) target[i * width + channel] = source[order[i] * width + channel];
    }
    result[name] = target;
  }
  for (let i = 0; i < count; i++) result.sourceIndices[i] = points.sourceIndices ? points.sourceIndices[order[i]] : (points.start || 0) + order[i];
  return result;
}
