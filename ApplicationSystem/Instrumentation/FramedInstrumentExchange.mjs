// Nodevision/ApplicationSystem/Instrumentation/FramedInstrumentExchange.mjs
// This injected stream exchange assembles bounded newline-terminated text or definite-length binary blocks.

function responseLength(bytes, limit) {
  if (!bytes.length) return null;
  let offset = 0;
  if (bytes[0] !== 35) {
    // HEADER ON with VERBOSE OFF can abbreviate CURVe to CURV. Match
    // incrementally so a newline inside binary samples is never treated as
    // a response terminator merely because the prefix arrived in pieces.
    const prefixes = [':CURVE ', ':CURV ', 'CURVE ', 'CURV ', ':TRACE:DATA ', ':TRAC:DATA ', 'TRACE:DATA ', 'TRAC:DATA ', ':DATA:DATA ', 'DATA:DATA '];
    const matching = prefixes.filter(prefix => {
      for (let i = 0; i < Math.min(prefix.length, bytes.length); i++) if (String.fromCharCode(bytes[i]).toUpperCase() !== prefix[i]) return false;
      return true;
    });
    if (!matching.length) return textLength(bytes);
    const complete = matching.find(prefix => bytes.length >= prefix.length);
    if (!complete) return null;
    offset = complete.length;
  }
  if (bytes[offset] !== 35) return textLength(bytes);
  if (bytes.length <= offset + 1) return null;
  const digitCount = bytes[offset + 1] - 48;
  if (digitCount < 1 || digitCount > 9) throw Error('Invalid binary block length header.');
  const headerEnd = offset + 2 + digitCount;
  if (bytes.length < headerEnd) return null;
  let payload = 0;
  for (let i = offset + 2; i < headerEnd; i++) {
    if (bytes[i] < 48 || bytes[i] > 57) throw Error('Invalid binary block length digits.');
    payload = payload * 10 + bytes[i] - 48;
  }
  const end = headerEnd + payload;
  if (end + 1 > limit) throw Error('Declared binary response exceeds limit.');
  if (bytes.length <= end) return null;
  if (bytes[end] === 10) return end + 1;
  if (bytes[end] === 13) {
    if (end + 2 > limit) throw Error('Binary response terminator exceeds limit.');
    if (bytes.length <= end + 1) return null;
    if (bytes[end + 1] === 10) return end + 2;
  }
  throw Error('Missing binary response terminator.');
}
function textLength(bytes) {
  const newline = bytes.indexOf(10);
  return newline < 0 ? null : newline + 1;
}

export function createFramedInstrumentExchange({ write, read, close }) {
  if (![write, read, close].every(item => typeof item === 'function')) throw TypeError('Injected stream functions required.');
  return Object.freeze({
    async exchange(command, { signal, maxBytes }) {
      await write(new TextEncoder().encode(`${command}\n`), { signal });
      const storage = new Uint8Array(maxBytes); let used = 0;
      for (;;) {
        const buffer = storage.subarray(0, used);
        if (signal.aborted) throw Error('Instrument request cancelled.');
        const length = responseLength(buffer, maxBytes);
        if (length !== null) {
          if (length !== buffer.length) throw Error('Unexpected trailing instrument response data.');
          return buffer.slice();
        }
        if (buffer.length >= maxBytes) throw Object.assign(Error('Instrument response exceeds limit.'), { bytesReceived: used });
        const chunk = await read({ signal, maxBytes: maxBytes - buffer.length });
        if (!(chunk instanceof Uint8Array) || !chunk.length) throw Object.assign(Error('Instrument disconnected during response.'), { bytesReceived: used });
        if (chunk.length > maxBytes - buffer.length) throw Error('Instrument read exceeded requested limit.');
        storage.set(chunk, used); used += chunk.length;
      }
    }, close
  });
}
