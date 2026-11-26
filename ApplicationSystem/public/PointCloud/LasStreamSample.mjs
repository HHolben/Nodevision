// Nodevision/ApplicationSystem/public/PointCloud/LasStreamSample.mjs
// This module selects bounded LAS records across one streamed response while retaining source identities and avoiding a full-file allocation.

import { parseLasHeader } from './LasHeader.mjs';
import { decodeLasPoints } from './LasPoints.mjs';
import { inspectLasProjectionMetadata } from './LasMetadata.mjs';
import { LAS_SAMPLE_BYTES, LAS_SAMPLE_POINTS } from './LasSample.mjs';

export const LAS_STREAM_RECORD_BYTES = 8 * 1024 * 1024;

export async function streamLasSample(url, expectedSize, signal, fetchFile = fetch, onProgress = () => {}) {
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 227) throw Error('Invalid LAS source size.');
  const response = await fetchFile(url, {
    headers: {Range: `bytes=0-${expectedSize - 1}`},
    cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
  });
  const range = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
  if (response.status !== 206 || !range || Number(range[1]) !== expectedSize - 1 || Number(range[2]) !== expectedSize) {
    await response.body?.cancel();
    throw Error('The LAS source changed or the server did not provide the requested full range.');
  }
  const reader = response.body.getReader();
  const prefix = new Uint8Array(Math.min(expectedSize, LAS_SAMPLE_BYTES));
  let received = 0, prefixLength = 0, header, metadata, records, indices, count = 0, selected = 0;

  // Each selected record is copied once, including records spanning stream chunks.
  function copySelected(bytes, absoluteStart) {
    const absoluteEnd = absoluteStart + bytes.length;
    while (selected < count) {
      const sourceStart = header.pointOffset + indices[selected] * header.recordLength;
      if (sourceStart >= absoluteEnd) break;
      const sourceEnd = sourceStart + header.recordLength;
      const from = Math.max(sourceStart, absoluteStart);
      const to = Math.min(sourceEnd, absoluteEnd);
      if (to > from) records.set(bytes.subarray(from - absoluteStart, to - absoluteStart), selected * header.recordLength + from - sourceStart);
      if (sourceEnd > absoluteEnd) break;
      selected++;
    }
  }
  function initialize() {
    header = parseLasHeader(prefix.subarray(0, prefixLength), expectedSize);
    metadata = inspectLasProjectionMetadata(prefix.subarray(0, prefixLength), header);
    count = Math.min(header.pointCount, LAS_SAMPLE_POINTS, Math.floor(LAS_STREAM_RECORD_BYTES / header.recordLength));
    if (header.pointCount && !count) throw Error('LAS record length exceeds the sampling memory budget.');
    indices = new Float64Array(count);
    records = new Uint8Array(count * header.recordLength);
    for (let i = 0; i < count; i++) indices[i] = count === 1 ? 0 : Math.floor(i * (header.pointCount - 1) / (count - 1));
    copySelected(prefix.subarray(0, prefixLength), 0);
  }
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('Sampling cancelled.', 'AbortError');
      const {value, done} = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array) || received + value.length > expectedSize) throw Error('LAS response exceeded its declared size.');
      let position = 0;
      if (!header) {
        const amount = Math.min(prefix.length - prefixLength, value.length);
        prefix.set(value.subarray(0, amount), prefixLength);
        prefixLength += amount;
        position += amount;
        if (prefixLength === prefix.length) initialize();
      }
      if (header && position < value.length) copySelected(value.subarray(position), received + position);
      received += value.length;
      onProgress(received, expectedSize);
    }
    if (received !== expectedSize || !header || selected !== count) throw Error('Incomplete LAS source stream.');
    const points = decodeLasPoints(records, header, count);
    points.sourceIndices = indices;
    return {header, metadata, points, sampling: count === header.pointCount ? 'all source points' : 'distributed source indices (full stream)', sourceBytes: expectedSize, sampledBytes: received};
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}
