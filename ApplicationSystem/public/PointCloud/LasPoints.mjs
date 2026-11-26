// Nodevision/ApplicationSystem/public/PointCloud/LasPoints.mjs
// This module decodes a bounded block of uncompressed LAS records into compact typed attribute arrays without changing the source coordinates.

import { LAS_MIN_RECORD_LENGTHS } from './LasHeader.mjs';

export function decodeLasPoints(bytes, header, limit = 100000, start = 0) {
  // Bound allocations independently of the point count declared in the file.
  if (!(bytes instanceof Uint8Array) || !Number.isSafeInteger(limit) || limit < 0 || limit > 100000) {
    throw Error('Invalid point decoding budget.');
  }
  if (!header || !Number.isSafeInteger(header.recordLength) || header.recordLength < 20 || !Number.isSafeInteger(header.pointCount) || header.pointCount < 0) {
    throw Error('Invalid LAS header.');
  }
  const minimum = LAS_MIN_RECORD_LENGTHS[header.format];
  if (!Number.isInteger(header.format) || minimum === undefined || header.recordLength < minimum ||
      !Array.isArray(header.scale) || header.scale.length !== 3 || header.scale.some(value => !Number.isFinite(value) || value <= 0) ||
      !Array.isArray(header.origin) || header.origin.length !== 3 || header.origin.some(value => !Number.isFinite(value))) {
    throw Error('Invalid LAS coordinate or point format metadata.');
  }
  if (!Number.isSafeInteger(start) || start < 0 || start > header.pointCount) throw Error('Invalid LAS point offset.');
  const count = Math.min(header.pointCount - start, limit);
  if (bytes.byteLength < count * header.recordLength) throw Error('Incomplete LAS point records.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const coordinates = new Float64Array(count * 3);
  const intensity = new Uint16Array(count);
  const classification = new Uint8Array(count);
  const returns = new Uint8Array(count);
  const returnCounts = new Uint8Array(count);
  const rgbOffset = ({2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30})[header.format];
  const rgb = rgbOffset === undefined ? null : new Uint16Array(count * 3);

  // LAS point formats 6–10 use wider return fields and a separate classification byte.
  for (let index = 0; index < count; index++) {
    const offset = index * header.recordLength;
    for (let axis = 0; axis < 3; axis++) {
      const value = view.getInt32(offset + axis * 4, true) * header.scale[axis] + header.origin[axis];
      if (!Number.isFinite(value)) throw Error('LAS point coordinate exceeds numeric limits.');
      coordinates[index * 3 + axis] = value;
    }
    intensity[index] = view.getUint16(offset + 12, true);
    const returnBits = view.getUint8(offset + 14);
    const mask = header.format >= 6 ? 15 : 7;
    returns[index] = returnBits & mask;
    returnCounts[index] = (returnBits >> (header.format >= 6 ? 4 : 3)) & mask;
    if (rgb) {
      for (let channel = 0; channel < 3; channel++) {
        rgb[index * 3 + channel] = view.getUint16(offset + rgbOffset + channel * 2, true);
      }
    }
    const value = view.getUint8(offset + (header.format >= 6 ? 16 : 15));
    classification[index] = header.format >= 6 ? value : value & 31;
  }
  return {start, count, coordinates, intensity, classification, returns, returnCounts, rgb};
}
