// Nodevision/ApplicationSystem/public/PointCloud/PlyHeader.mjs
// This module validates a bounded PLY header and describes scalar vertex records while distinguishing point-only data from polygon meshes.

export const PLY_TYPES = {
  char: [1, 'getInt8'], int8: [1, 'getInt8'], uchar: [1, 'getUint8'], uint8: [1, 'getUint8'],
  short: [2, 'getInt16'], int16: [2, 'getInt16'], ushort: [2, 'getUint16'], uint16: [2, 'getUint16'],
  int: [4, 'getInt32'], int32: [4, 'getInt32'], uint: [4, 'getUint32'], uint32: [4, 'getUint32'],
  float: [4, 'getFloat32'], float32: [4, 'getFloat32'], double: [8, 'getFloat64'], float64: [8, 'getFloat64'],
};
export const PLY_HEADER_LIMIT = 65536;

export function parsePlyHeader(bytes) {
  if (!(bytes instanceof Uint8Array)) throw Error('Invalid PLY source.');
  const limit = Math.min(bytes.length, PLY_HEADER_LIMIT);
  let end = -1;
  for (let i = 0; i < limit; i++) {
    if (bytes[i] !== 10) continue;
    const start = Math.max(0, i - 11);
    const line = new TextDecoder().decode(bytes.subarray(start, i)).replace(/\r$/, '');
    if ((line === 'end_header' || line.endsWith('\nend_header'))) { end = i + 1; break; }
  }
  if (end < 0) throw Error('PLY header is missing or exceeds 64 KiB.');
  const lines = new TextDecoder('ascii').decode(bytes.subarray(0, end)).split(/\r?\n/);
  if (lines[0] !== 'ply') throw Error('Not a PLY file.');
  let format = null, current = null, vertexCount = null, mesh = false, stride = 0;
  const properties = [], names = new Set();
  for (const line of lines.slice(1)) {
    const fields = line.trim().split(/\s+/);
    if (fields[0] === 'comment' || fields[0] === 'obj_info' || fields[0] === 'end_header' || !fields[0]) continue;
    if (fields[0] === 'format') {
      if (format || fields[2] !== '1.0' || !['ascii', 'binary_little_endian'].includes(fields[1])) throw Error('Unsupported PLY format.');
      format = fields[1];
    } else if (fields[0] === 'element') {
      const count = Number(fields[2]);
      if (!Number.isSafeInteger(count) || count < 0) throw Error('Invalid PLY element count.');
      current = fields[1];
      if (current === 'vertex') {
        if (vertexCount !== null || properties.length) throw Error('Invalid PLY vertex declaration.');
        vertexCount = count;
      } else if (count > 0) {
        mesh = true;
      }
    } else if (fields[0] === 'property' && current === 'vertex') {
      const type = PLY_TYPES[fields[1]], name = fields[2];
      if (!type || !name || names.has(name)) throw Error('Unsupported or duplicate PLY vertex property.');
      names.add(name);
      properties.push({name, type: fields[1], offset: stride});
      stride += type[0];
    }
  }
  if (!format || vertexCount === null || !['x', 'y', 'z'].every(name => names.has(name)) || !stride) throw Error('PLY vertices require a format and x, y, z properties.');
  return {format, vertexCount, properties, stride, dataOffset: end, mesh};
}
