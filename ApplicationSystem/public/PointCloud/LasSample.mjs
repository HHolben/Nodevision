// Nodevision/ApplicationSystem/public/PointCloud/LasSample.mjs
// This module loads one bounded, self-consistent LAS response and selects point records without requiring large source files in memory.

import { parseLasHeader } from './LasHeader.mjs';
import { decodeLasPoints } from './LasPoints.mjs';
import { inspectLasProjectionMetadata } from './LasMetadata.mjs';

export const LAS_SAMPLE_BYTES = 4 * 1024 * 1024;
export const LAS_SAMPLE_POINTS = 100000;
export const LAS_DISTRIBUTED_MAX_BYTES = 32 * 1024 * 1024;

export async function loadLasSample(url, signal, fetchFile = fetch, expectedSize = null) {
  const budget = Number.isSafeInteger(expectedSize) && expectedSize > 0 && expectedSize <= LAS_DISTRIBUTED_MAX_BYTES
    ? expectedSize : LAS_SAMPLE_BYTES;
  // One HTTP response contains both the header and the point records, avoiding cross-request source revision races.
  const response = await fetchFile(url, {
    headers: {Range: `bytes=0-${budget - 1}`},
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal
  });
  if (response.status !== 206) {
    await response.body?.cancel();
    throw Error(response.ok ? 'The server did not honor bounded byte ranges.' : `File unavailable (HTTP ${response.status}).`);
  }
  const range = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
  const end = Number(range?.[1]);
  const size = Number(range?.[2]);
  if (!range || !Number.isSafeInteger(size) || end >= budget || end >= size) {
    await response.body?.cancel();
    throw Error('Invalid byte range response.');
  }
  const bytes = new Uint8Array(end + 1);
  const reader = response.body.getReader();
  let offset = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    if (offset + value.length > bytes.length) {
      await reader.cancel();
      throw Error('Byte range exceeded its declared length.');
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== bytes.length) throw Error('Incomplete byte range response.');
  const header = parseLasHeader(bytes, size);
  const metadata = inspectLasProjectionMetadata(bytes, header);
  const available = Math.max(0, Math.floor((bytes.length - header.pointOffset) / header.recordLength));
  const count = Math.min(header.pointCount, LAS_SAMPLE_POINTS, available);
  if (header.pointCount && !count) throw Error('LAS point records begin beyond the preview byte budget.');
  const complete = available >= header.pointCount;
  const distributed = complete && count < header.pointCount;
  let records = bytes.subarray(header.pointOffset, header.pointOffset + count * header.recordLength);
  let sourceIndices = null;
  if (distributed) {
    records = new Uint8Array(count * header.recordLength);
    sourceIndices = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      const index = count === 1 ? 0 : Math.floor(i * (header.pointCount - 1) / (count - 1));
      sourceIndices[i] = index;
      const from = header.pointOffset + index * header.recordLength;
      records.set(bytes.subarray(from, from + header.recordLength), i * header.recordLength);
    }
  }
  const points = decodeLasPoints(records, header, count);
  points.sourceIndices = sourceIndices;
  const sampling = distributed ? 'distributed source indices' : complete ? 'all source points' : 'source-order prefix';
  return {header, metadata, points, sampling, sourceBytes: size, sampledBytes: bytes.length};
}
