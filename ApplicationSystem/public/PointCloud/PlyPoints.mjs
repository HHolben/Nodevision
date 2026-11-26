// Nodevision/ApplicationSystem/public/PointCloud/PlyPoints.mjs
// This module decodes bounded point-only PLY vertices into a shared typed-array point model while preserving source indices and explicitly absent attributes.

import { PLY_TYPES, parsePlyHeader } from './PlyHeader.mjs';

export const PLY_MAX_BYTES = 32 * 1024 * 1024;
export const PLY_ASCII_MAX_BYTES = 8 * 1024 * 1024;
export const PLY_MAX_POINTS = 100000;

export function decodePlyPoints(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > PLY_MAX_BYTES) throw Error('PLY exceeds the preview byte budget.');
  const header = parsePlyHeader(bytes);
  if (header.mesh) throw Error('PLY contains non-point elements and belongs in the existing mesh or text workflow.');
  if (header.format === 'ascii' && bytes.length > PLY_ASCII_MAX_BYTES) throw Error('ASCII PLY exceeds the preview byte budget.');
  if (header.vertexCount < 1) throw Error('PLY has no points to display.');
  const count = Math.min(header.vertexCount, PLY_MAX_POINTS);
  const indices = new Float64Array(count), coordinates = new Float64Array(count * 3);
  const names = header.properties.map(property => property.name);
  const colorProps = ['red', 'green', 'blue'].map(name => header.properties.find(property => property.name === name));
  const color = colorProps.every(property => property && ['uchar', 'uint8', 'ushort', 'uint16'].includes(property.type));
  const rgb = color ? new Uint16Array(count * 3) : null;
  const normals = ['nx', 'ny', 'nz'].every(name => names.includes(name)) ? new Float32Array(count * 3) : null;
  const readRows = header.format === 'ascii' ? new TextDecoder().decode(bytes.subarray(header.dataOffset)).trim().split(/\r?\n/) : null;
  if (readRows && readRows.length < header.vertexCount) throw Error('Incomplete PLY vertex data.');
  if (!readRows && (!Number.isSafeInteger(header.dataOffset + header.vertexCount * header.stride) || header.dataOffset + header.vertexCount * header.stride > bytes.length)) throw Error('Incomplete PLY vertex data.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const get = (index, name, row) => {
    const position = names.indexOf(name), property = header.properties[position];
    const value = row ? Number(row[position]) : view[PLY_TYPES[property.type][1]](header.dataOffset + index * header.stride + property.offset, true);
    if (!Number.isFinite(value)) throw Error(`Invalid PLY ${name} value.`);
    return value;
  };
  for (let i = 0; i < count; i++) {
    const index = count === 1 ? 0 : Math.floor(i * (header.vertexCount - 1) / (count - 1));
    const row = readRows ? readRows[index].trim().split(/\s+/) : null;
    if (row && (row.length !== header.properties.length || row.some(value => value === ''))) throw Error('Malformed PLY vertex row.');
    indices[i] = index;
    ['x', 'y', 'z'].forEach((name, axis) => { coordinates[i * 3 + axis] = get(index, name, row); });
    if (normals) ['nx', 'ny', 'nz'].forEach((name, axis) => {
      normals[i * 3 + axis] = get(index, name, row);
      if (!Number.isFinite(normals[i * 3 + axis])) throw Error('Invalid PLY normal value.');
    });
    if (rgb) colorProps.forEach((property, channel) => {
      const value = get(index, property.name, row), max = PLY_TYPES[property.type][0] === 1 ? 255 : 65535;
      if (!Number.isInteger(value) || value < 0 || value > max) throw Error('Invalid PLY color value.');
      rgb[i * 3 + channel] = max === 255 ? value * 257 : value;
    });
  }
  return {header, points: {count, coordinates, sourceIndices: indices, intensity: null, classification: null, returns: null, returnCounts: null, rgb, normals}, sampling: count < header.vertexCount ? 'distributed source indices' : 'all source points'};
}
