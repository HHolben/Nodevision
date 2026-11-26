// Nodevision/ApplicationSystem/public/PointCloud/LasMetadata.mjs
// This module safely identifies standard LAS projection metadata records without inventing a coordinate reference system or interpreting unsupported definitions.

export function inspectLasProjectionMetadata(bytes, header) {
  if (!(bytes instanceof Uint8Array) || !Number.isSafeInteger(header?.variableLengthRecords) || header.variableLengthRecords < 0 ||
      !Number.isSafeInteger(header.headerSize) || !Number.isSafeInteger(header.pointOffset)) throw Error('Invalid LAS metadata layout.');
  if (header.variableLengthRecords > 4096) throw Error('LAS metadata record count exceeds the preview budget.');
  const limit = Math.min(bytes.length, header.pointOffset);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = header.headerSize;
  const found = new Set();
  let wkt = null;
  let wktTruncated = false;
  let wktRecords = 0;
  // VLRs use a fixed 54-byte header followed by a bounded payload.
  for (let i = 0; i < header.variableLengthRecords; i++) {
    if (offset + 54 > header.pointOffset) throw Error('LAS metadata record header overlaps point data.');
    if (offset + 54 > limit) throw Error('LAS metadata record header lies beyond the bounded preview.');
    const user = String.fromCharCode(...bytes.subarray(offset + 2, offset + 18)).replace(/\0.*$/, '').trim();
    const id = view.getUint16(offset + 18, true);
    const length = view.getUint16(offset + 20, true);
    offset += 54;
    if (offset + length > header.pointOffset) throw Error('LAS metadata record overlaps point data.');
    if (offset + length > limit) throw Error('LAS metadata record lies beyond the bounded preview.');
    if (user === 'LASF_Projection') {
      if (id === 2112) {
        found.add('WKT');
        wktRecords++;
        if (wkt === null) {
          const maximum = 16384;
          wktTruncated = length > maximum;
          wkt = new TextDecoder().decode(bytes.subarray(offset, offset + Math.min(length, maximum))).replace(/\0.*$/s, '');
        }
      }
      if ([34735, 34736, 34737].includes(id)) found.add('GeoTIFF keys');
    }
    offset += length;
  }
  return {projectionRecords: [...found], crs: 'unknown', wkt, wktTruncated, wktRecords};
}
