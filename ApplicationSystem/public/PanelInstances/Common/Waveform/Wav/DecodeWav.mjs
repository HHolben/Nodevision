// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs
// This module decodes uncompressed WAV frames into independent shared waveform channels while preserving original sample values, sample rate, and encoding provenance.

import { parseWavFormat } from "./WavFormat.mjs";
import { createChannel } from "../Channel.mjs";
import { createDocument } from "../Document.mjs";

const speakers = ["Front Left", "Front Right", "Front Center", "Low Frequency", "Back Left", "Back Right", "Front Left of Center", "Front Right of Center", "Back Center", "Side Left", "Side Right", "Top Center", "Top Front Left", "Top Front Center", "Top Front Right", "Top Back Left", "Top Back Center", "Top Back Right"];
export function decodeWav(bytes, { filename = "", id = filename || "wav" } = {}) {
  const f = parseWavFormat(bytes), { view, channels, bits, encoding, frames } = f;
  const Type = encoding === 3 ? (bits === 32 ? Float32Array : Float64Array) : ({ 8: Uint8Array, 16: Int16Array, 24: Int32Array, 32: Int32Array })[bits];
  const arrays = Array.from({ length: channels }, () => new Type(frames));
  const step = bits / 8;
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) {
    const p = f.data.start + i * f.align + c * step;
    let value;
    if (encoding === 3) value = bits === 32 ? view.getFloat32(p, true) : view.getFloat64(p, true);
    else if (bits === 8) value = view.getUint8(p);
    else if (bits === 16) value = view.getInt16(p, true);
    else if (bits === 24) value = (view.getUint8(p) | view.getUint8(p + 1) << 8 | view.getUint8(p + 2) << 16) << 8 >> 8;
    else value = view.getInt32(p, true);
    if (!Number.isFinite(value)) throw new RangeError("WAV samples must be finite");
    arrays[c][i] = value;
  }
  const labels = f.mask ? speakers.filter((_, i) => f.mask & (1 << i)) : [];
  const calibration = encoding === 3 ? { unit: "" } : { rawOffset: bits === 8 ? 128 : 0, multiplier: 1 / 2 ** (bits - 1), unit: "" };
  const metadata = { formatId: f.format, encoding: encoding === 1 ? "PCM" : "IEEE float", sampleRate: f.rate, channelCount: channels, bitsPerSample: bits, validBitsPerSample: f.validBits, frameCount: frames, channelMask: f.mask };
  const output = arrays.map((samples, i) => createChannel({ id: `channel-${i + 1}`, name: labels[i] || `Channel ${i + 1}`, samples, ownership: "transfer", timing: { rate: f.rate }, calibration, metadata: { index: i } }));
  return createDocument({ id, title: filename, channels: output, provenance: { sourceType: "file", sourceFormat: "WAV", filename }, metadata });
}
