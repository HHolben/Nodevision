// Nodevision/ApplicationSystem/public/PointCloud/LasHeader.mjs
// This module validates and parses a LAS public header without loading point data or assuming a coordinate reference system.

export const LAS_MIN_RECORD_LENGTHS = [20, 28, 26, 34, 57, 63, 30, 36, 38, 59, 67];

export function parseLasHeader(bytes, fileSize) {
  // Validate the fixed header, point format and file layout before reading data.
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 227) throw Error('Incomplete LAS public header.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'LASF') throw Error('Not a LAS file.');
  const major = view.getUint8(24);
  const minor = view.getUint8(25);
  if (major !== 1 || minor > 4) throw Error('Unsupported LAS version.');
  const minimumHeader = minor >= 4 ? 375 : minor >= 3 ? 235 : 227;
  const headerSize = view.getUint16(94, true);
  const pointOffset = view.getUint32(96, true);
  const variableLengthRecords = view.getUint32(100, true);
  if (headerSize < minimumHeader || bytes.byteLength < minimumHeader || pointOffset < headerSize) {
    throw Error('Invalid or incomplete LAS public header.');
  }
  const format = view.getUint8(104);
  if (format & 0xc0) throw Error('Compressed LAS/LAZ is not supported.');
  const recordLength = view.getUint16(105, true);
  const maximumFormat = [0, 1, 3, 5, 10][minor];
  if (format > maximumFormat || recordLength < LAS_MIN_RECORD_LENGTHS[format]) throw Error('Invalid LAS point format or record length.');

  // Preserve the full extended point count while rejecting unsafe JavaScript offsets.
  let count = BigInt(view.getUint32(107, true));
  if (minor === 4) {
    const extended = view.getBigUint64(247, true);
    if (extended) count = extended;
    else if (format >= 6 && count) throw Error('Invalid LAS 1.4 point count.');
  }
  if (count > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('LAS point count exceeds safe addressing.');
  const pointCount = Number(count);
  const end = pointOffset + pointCount * recordLength;
  if (!Number.isSafeInteger(end) || (fileSize !== undefined && (!Number.isSafeInteger(fileSize) || end > fileSize))) {
    throw Error('LAS point records exceed the source size.');
  }

  // Bounds remain in source units; a LAS header alone does not establish the CRS.
  const scale = [131, 139, 147].map(offset => view.getFloat64(offset, true));
  const origin = [155, 163, 171].map(offset => view.getFloat64(offset, true));
  const bounds = [[187, 179], [203, 195], [219, 211]].map(pair => pair.map(offset => view.getFloat64(offset, true)));
  const invalidBounds = bounds.some(([min, max]) => !Number.isFinite(min) || !Number.isFinite(max) || min > max);
  if (scale.some(value => !Number.isFinite(value) || value <= 0) || origin.some(value => !Number.isFinite(value)) || invalidBounds) {
    throw Error('Invalid LAS coordinate metadata.');
  }
  return {version: `${major}.${minor}`, headerSize, pointOffset, variableLengthRecords, format, recordLength, pointCount, scale, origin, bounds, crs: 'unknown'};
}
