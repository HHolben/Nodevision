// Replace only explicitly edited vertex coordinates. All unrelated source text,
// including whitespace, color/weight fields, comments and line endings, is kept.
export function updateObjVertexCoordinates(source, updates) {
  if (!(updates instanceof Map)) throw new TypeError('Vertex updates must be a map.');
  for (const [index, point] of updates) {
    if (!Number.isInteger(index) || index < 0 || !Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) throw new Error('Invalid OBJ vertex update.');
  }
  const segments = String(source).split(/(\r\n|\n)/);
  let vertexIndex = 0;
  const applied = new Set();
  for (let i = 0; i < segments.length; i += 2) {
    const line = segments[i];
    const clean = line.split('#')[0].trim();
    if (!clean) continue;
    const [kind, ...values] = clean.split(/\s+/);
    if (kind !== 'v') continue;
    const point = values.slice(0, 3).map(Number);
    if (point.length !== 3 || !point.every(Number.isFinite)) continue;
    const index = vertexIndex++;
    if (!updates.has(index)) continue;
    const next = updates.get(index);
    applied.add(index);
    if (point.every((value, axis) => Object.is(value, next[axis]) || value === next[axis])) continue;
    const match = line.match(/^([ \t]*v[ \t]+)([^\s#]+)([ \t]+)([^\s#]+)([ \t]+)([^\s#]+)(.*)$/);
    if (!match) throw new Error('Cannot safely update an OBJ vertex record.');
    segments[i] = match[1] + String(next[0]) + match[3] + String(next[1]) + match[5] + String(next[2]) + match[7];
  }
  if (applied.size !== updates.size) throw new Error('An OBJ vertex no longer exists; the source was not changed.');
  return segments.join('');
}
