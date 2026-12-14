// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs
// This module validates RIFF WAVE chunks and uncompressed format descriptions before sample allocation or decoding, including supported extensible subformats.

function tag(v, p) { return String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + p, 4)); }
function fail(message) { throw new Error(`Invalid or unsupported WAV: ${message}`); }
export function parseWavFormat(bytes) {
  let view;
  if (bytes instanceof ArrayBuffer) view = new DataView(bytes);
  else if (ArrayBuffer.isView(bytes)) view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  else throw new TypeError("WAV data must be an ArrayBuffer or view");
  if (view.byteLength < 12 || tag(view, 0) !== "RIFF" || tag(view, 8) !== "WAVE") fail("expected RIFF/WAVE header");
  const end = view.getUint32(4, true) + 8;
  if (end < 12 || end > view.byteLength) fail("RIFF boundary exceeds file");
  let fmt, data;
  for (let p = 12; p < end;) {
    if (p + 8 > end) fail("truncated chunk header");
    const name = tag(view, p), length = view.getUint32(p + 4, true), start = p + 8;
    const next = start + length + (length % 2);
    if (next > end) fail("truncated chunk or padding");
    if (name === "fmt ") { if (fmt) fail("duplicate format chunk"); fmt = { start, length }; }
    if (name === "data") { if (data) fail("multiple data chunks"); data = { start, length }; }
    p = next;
  }
  if (!fmt || fmt.length < 16 || !data) fail("missing format or data chunk");
  const p = fmt.start, format = view.getUint16(p, true), channels = view.getUint16(p + 2, true);
  const rate = view.getUint32(p + 4, true), byteRate = view.getUint32(p + 8, true);
  const align = view.getUint16(p + 12, true), bits = view.getUint16(p + 14, true);
  if (fmt.length > 16 && (fmt.length < 18 || 18 + view.getUint16(p + 16, true) > fmt.length)) fail("truncated format extension");
  let encoding = format, validBits = bits, mask = null;
  if (format === 0xfffe) {
    if (fmt.length < 40 || view.getUint16(p + 16, true) < 22 || 18 + view.getUint16(p + 16, true) > fmt.length) fail("truncated extensible format");
    validBits = view.getUint16(p + 18, true); mask = view.getUint32(p + 20, true);
    const tail = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
    encoding = view.getUint32(p + 24, true);
    if (!tail.every((v, i) => view.getUint8(p + 28 + i) === v)) fail("unknown extensible subformat GUID");
    if (validBits !== bits) fail("extensible valid bits must equal container bits");
    let count = 0; for (let m = mask; m; m >>>= 1) count += m & 1;
    if (mask && (count !== channels || (mask & 0xfffc0000))) fail("invalid channel mask");
  }
  if (!channels || !rate) fail("zero channels or sample rate");
  if (!((encoding === 1 && [8, 16, 24, 32].includes(bits)) || (encoding === 3 && [32, 64].includes(bits)))) fail("unsupported encoding or bit depth");
  if (align !== channels * (bits / 8) || byteRate !== rate * align || data.length % align) fail("invalid frame alignment or byte rate");
  return { view, format, encoding, channels, rate, bits, validBits, mask, align, fmt, data, frames: data.length / align };
}
