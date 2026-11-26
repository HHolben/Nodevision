// Nodevision/ApplicationSystem/public/PointCloud/PlySource.mjs
// This module reads bounded PLY byte ranges through the existing authenticated Notebook route and rejects servers that ignore range or length limits.

export async function readPlyRange(url, end, signal, fetchFile = fetch, expectedSize = null) {
  const response = await fetchFile(url, {headers: {Range: `bytes=0-${end}`}, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal});
  const match = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
  const last = Number(match?.[1]), size = Number(match?.[2]);
  if (response.status !== 206 || !match || !Number.isSafeInteger(size) || last > end || last >= size || (expectedSize !== null && size !== expectedSize)) {
    await response.body?.cancel();
    throw Error('PLY byte range unavailable or source size changed.');
  }
  const bytes = new Uint8Array(last + 1);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) throw Error('PLY byte range exceeded its declared length.');
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== bytes.length) throw Error('Incomplete PLY byte range.');
    return {bytes, size};
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}
