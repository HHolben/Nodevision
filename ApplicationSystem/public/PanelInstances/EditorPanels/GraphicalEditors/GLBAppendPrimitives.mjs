// Append new mesh nodes to an existing GLB without rebuilding its original scene.
// The input and each primitive are immutable. Only the default scene is extended.
const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const align4 = n => (n + 3) & ~3;

export function readGlbDocument(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) throw Error('Invalid GLB 2.0 header.');
  let offset = 12, json = null, binary = null, chunks = 0;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw Error('Truncated GLB chunk header.');
    const size = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    offset += 8;
    if (size % 4 || offset + size > bytes.length) throw Error('Invalid GLB chunk length.');
    const chunk = bytes.subarray(offset, offset + size);
    if (chunks === 0 && type === JSON_CHUNK) json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(chunk).trimEnd());
    else if (chunks === 1 && type === BIN_CHUNK) binary = chunk.slice();
    else throw Error('Unsupported GLB chunk layout; the original document was not changed.');
    offset += size; chunks++;
  }
  if (!json || !Array.isArray(json.scenes) || !json.scenes[json.scene ?? 0]) throw Error('The GLB has no writable default scene.');
  if (binary && (!json.buffers?.[0] || json.buffers[0].uri || json.buffers[0].byteLength > binary.length)) throw Error('GLB binary buffer is inconsistent.');
  if (!binary && json.buffers?.length) throw Error('GLB with external buffers cannot be extended safely.');
  return { json, binary: binary || new Uint8Array() };
}

export function appendGlbPrimitives(input, primitives) {
  const original = readGlbDocument(input);
  if (!Array.isArray(primitives)) throw Error('Primitive list required.');
  // In particular, do not create an empty buffer with no BIN chunk when all
  // insertions were undone: that would produce an invalid, unreadable GLB.
  if (!primitives.length) return input instanceof Uint8Array ? input.slice() : new Uint8Array(input).slice();
  const json = structuredClone(original.json), scene = json.scenes[json.scene ?? 0];
  for (const key of ['nodes', 'meshes', 'accessors', 'bufferViews']) json[key] ||= [];
  scene.nodes ||= [];
  if (!json.buffers?.length) json.buffers = [{ byteLength: 0 }];
  const pieces = [original.binary];
  let length = original.binary.length;
  function append(data, target) {
    const padding = align4(length) - length;
    if (padding) { pieces.push(new Uint8Array(padding)); length += padding; }
    const index = json.bufferViews.length;
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.byteLength, target });
    pieces.push(data); length += data.byteLength;
    return index;
  }
  function floats(values) {
    const out = new Uint8Array(values.length * 4), v = new DataView(out.buffer);
    values.forEach((x, i) => {
      if (!Number.isFinite(Math.fround(x))) throw Error('Primitive coordinate exceeds the GLB float range.');
      v.setFloat32(i * 4, x, true);
    });
    return out;
  }
  for (const primitive of primitives) {
    const positions = Array.from(primitive.positions || []), indices = Array.from(primitive.indices || []);
    if (!positions.length || positions.length % 3 || !positions.every(Number.isFinite)) throw Error('Invalid primitive positions.');
    const count = positions.length / 3, point = primitive.mode === 0;
    if (count > 1000000 || indices.length > 6000000) throw Error('Primitive is too large for the append-only GLB writer.');
    if (point ? (count !== 1 || indices.length) : (!indices.length || indices.length % 3 || indices.some(n => !Number.isInteger(n) || n < 0 || n >= count))) throw Error('Invalid primitive topology.');
    if (!point && new Set(indices).size !== count) throw Error('A triangle mesh has loose vertices that cannot be saved safely.');
    for (let i = 0; i < indices.length; i += 3) {
      const [a,b,c] = indices.slice(i, i + 3).map(index => positions.slice(index * 3, index * 3 + 3).map(Math.fround));
      const u = b.map((n,j) => n - a[j]), v = c.map((n,j) => n - a[j]);
      if (Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]) === 0) throw Error('A primitive contains a degenerate triangle.');
    }
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    positions.forEach((n, i) => { const axis = i % 3; min[axis] = Math.min(min[axis], n); max[axis] = Math.max(max[axis], n); });
    const positionAccessor = json.accessors.length;
    json.accessors.push({ bufferView: append(floats(positions), 34962), componentType: 5126, count, type: 'VEC3', min, max });
    const meshPrimitive = { attributes: { POSITION: positionAccessor }, mode: point ? 0 : 4 };
    if (primitive.material) {
      json.materials ||= [];
      meshPrimitive.material = json.materials.length;
      json.materials.push(structuredClone(primitive.material));
    }
    if (primitive.normals) {
      const normals = Array.from(primitive.normals);
      if (normals.length !== positions.length || !normals.every(Number.isFinite)) throw Error('Invalid primitive normals.');
      meshPrimitive.attributes.NORMAL = json.accessors.length;
      json.accessors.push({ bufferView: append(floats(normals), 34962), componentType: 5126, count, type: 'VEC3' });
    }
    if (!point) {
      const data = new Uint8Array(indices.length * 4), view = new DataView(data.buffer);
      indices.forEach((n,i) => view.setUint32(i * 4, n, true));
      meshPrimitive.indices = json.accessors.length;
      json.accessors.push({ bufferView: append(data, 34963), componentType: 5125, count: indices.length, type: 'SCALAR' });
    }
    const meshIndex = json.meshes.length;
    json.meshes.push({ name: primitive.name || 'Nodevision primitive', primitives: [meshPrimitive] });
    const node = { name: primitive.name || 'Nodevision primitive', mesh: meshIndex };
    for (const [key, size] of [['translation',3], ['rotation',4], ['scale',3]]) {
      if (primitive[key] != null) {
        const value = Array.from(primitive[key]);
        if (value.length !== size || !value.every(Number.isFinite)) throw Error('Invalid primitive transform.');
        node[key] = value;
      }
    }
    scene.nodes.push(json.nodes.length); json.nodes.push(node);
  }
  const binaryLength = align4(length), binary = new Uint8Array(binaryLength);
  let cursor = 0; for (const piece of pieces) { binary.set(piece, cursor); cursor += piece.length; }
  json.buffers[0].byteLength = length;
  const encoded = new TextEncoder().encode(JSON.stringify(json)), jsonLength = align4(encoded.length);
  const output = new Uint8Array(12 + 8 + jsonLength + (binaryLength ? 8 + binaryLength : 0));
  const header = new DataView(output.buffer);
  header.setUint32(0, MAGIC, true); header.setUint32(4, 2, true); header.setUint32(8, output.length, true);
  header.setUint32(12, jsonLength, true); header.setUint32(16, JSON_CHUNK, true);
  output.fill(0x20, 20, 20 + jsonLength); output.set(encoded, 20);
  if (binaryLength) { const offset = 20 + jsonLength; header.setUint32(offset, binaryLength, true); header.setUint32(offset + 4, BIN_CHUNK, true); output.set(binary, offset + 8); }
  return output;
}
