// AFG3000 programmer manual, pp. 2-104 and 4-3: big-endian words in an
// IEEE 488.2 definite block. The documented example uses codes 0..16382.
import { tekAfg3102Capabilities as profile } from './TekAfg3102Capabilities.mjs';

export function encodeAfg3102Waveform(samples) {
  if (!(samples instanceof Float32Array || samples instanceof Float64Array) || samples.length < profile.minimumPoints || samples.length > profile.maximumPoints) throw Error('AFG3102 waveform must contain 2 to 131072 samples.');
  const bytes = new Uint8Array(samples.length * 2), view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    if (!Number.isFinite(sample) || sample < -1 || sample > 1) throw Error('AFG3102 waveform sample outside normalized range; no clipping applied.');
    view.setUint16(i * 2, Math.round((sample + 1) * 8191), false);
  }
  const length = String(bytes.length), header = new TextEncoder().encode(`#${length.length}${length}`), result = new Uint8Array(header.length + bytes.length);
  result.set(header); result.set(bytes, header.length); return result;
}

export function decodeAfg3102Waveform(block) {
  if (!(block instanceof Uint8Array) || block[0] !== 35 || block[1] < 49 || block[1] > 57) throw Error('Malformed AFG3102 binary block.');
  const digits = block[1] - 48, end = 2 + digits;
  if (block.length < end || !/^[0-9]+$/.test(new TextDecoder().decode(block.subarray(2, end)))) throw Error('Malformed AFG3102 binary block length.');
  const length = Number(new TextDecoder().decode(block.subarray(2, end)));
  if (length < 4 || length > profile.maximumPoints * 2 || length % 2 || block.length !== end + length) throw Error('Incomplete or oversized AFG3102 waveform block.');
  const view = new DataView(block.buffer, block.byteOffset + end, length), samples = new Float64Array(length / 2);
  for (let i = 0; i < samples.length; i++) {
    const code = view.getUint16(i * 2, false);
    if (code > 16382) throw Error('AFG3102 waveform code exceeds the documented example range.');
    samples[i] = code / 8191 - 1;
  }
  return samples;
}
