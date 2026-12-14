// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs
// This module applies bounded recording edits to supported PCM16 RIFF files while preserving untouched sample bytes and explicitly safe chunks.

import { parseWavFormat } from './WavFormat.mjs';
import { applyRecording } from './RecordingEdit.mjs';
import { encodePcm16Sample, MAX_WAV_BYTES } from './EncodeWav.mjs';

const infoTags = new Set(['INAM', 'IART', 'ICMT', 'ICRD', 'ISFT', 'ICOP', 'IENG', 'IPRD', 'IGNR', 'ISBJ']);
const tag = (view, at) => String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, 4));

function safeInfo(view, start, length) {
  if (length < 4 || tag(view, start) !== 'INFO') return false;
  const end = start + length;
  for (let p = start + 4; p < end;) {
    if (p + 8 > end || !infoTags.has(tag(view, p))) return false;
    const next = p + 8 + view.getUint32(p + 4, true) + (view.getUint32(p + 4, true) % 2);
    if (next > end) return false;
    p = next;
  }
  return true;
}

// Refuse unknown or positional chunks rather than retaining potentially stale offsets.
export function inspectPcm16RecordingFile(bytes) {
  const format = parseWavFormat(bytes), { view } = format;
  if (format.format !== 1 || format.encoding !== 1 || format.bits !== 16) throw new Error('Recording requires an uncompressed PCM16 WAV; this format cannot be preserved');
  const end = view.getUint32(4, true) + 8;
  if (end !== view.byteLength || end > MAX_WAV_BYTES || format.channels > 32) throw new Error('WAV size or trailing data cannot be preserved');
  for (let p = 12; p < end;) {
    const name = tag(view, p), length = view.getUint32(p + 4, true), start = p + 8;
    if (name === 'fmt ' && length !== 16 && !(length === 18 && view.getUint16(start + 16, true) === 0)) throw new Error('Recording cannot safely preserve this WAV format extension');
    if (!['fmt ', 'data', 'JUNK', 'PAD '].includes(name) && !(name === 'LIST' && safeInfo(view, start, length))) throw new Error(`Recording cannot safely preserve WAV chunk ${name}`);
    p = start + length + length % 2;
  }
  return format;
}

export function writePcm16Recording(bytes, recording, { mode = 'overwrite', startFrame, mapping, unitsPerFullScale, adoptSampleRate = false } = {}) {
  const format = inspectPcm16RecordingFile(bytes), { view, frames, channels, align, data, fmt } = format;
  if (typeof adoptSampleRate !== 'boolean') throw new TypeError('Invalid WAV sample rate selection');
  if (adoptSampleRate && (frames !== 0 || !Number.isSafeInteger(recording?.sampleRate) || recording.sampleRate < 1 || recording.sampleRate * align > 0xffffffff)) throw new RangeError('Only an empty WAV can adopt a compatible acquisition sample rate');
  const rate = adoptSampleRate ? recording.sampleRate : format.rate;
  if (mode === 'append') startFrame = frames;
  if (!['append', 'overwrite'].includes(mode) || !Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > frames) throw new RangeError('Invalid recording position');
  if (!Array.isArray(mapping) || !recording?.channels || new Set(mapping.map(item => item.source)).size !== recording.channels.length) throw new Error('Every recording channel requires an explicit destination');
  const projected = Math.round((recording.channels[0]?.length || 0) * rate / recording.sampleRate);
  if (!Number.isSafeInteger(projected) || projected < 1 || Math.max(frames, startFrame + projected) * align + view.byteLength - data.length > MAX_WAV_BYTES) throw new RangeError('Edited WAV exceeds the file size limit');
  const converted = applyRecording({ sampleRate: rate, channels: Array.from({ length: channels }, () => new Float64Array(0)) }, recording,
    { mode: 'overwrite', startFrame: 0, mapping, unitsPerFullScale });
  const newFrames = Math.max(frames, startFrame + converted.endFrame), newDataBytes = newFrames * align;
  const fileBytes = view.byteLength - data.length + newDataBytes;
  if (!Number.isSafeInteger(fileBytes) || fileBytes > MAX_WAV_BYTES || fileBytes - 8 > 0xffffffff) throw new RangeError('Edited WAV exceeds the file size limit');
  const output = new Uint8Array(fileBytes), source = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  output.set(source.subarray(0, data.start), 0);
  output.set(source.subarray(data.start, data.start + data.length), data.start);
  output.set(source.subarray(data.start + data.length), data.start + newDataBytes);
  const target = new DataView(output.buffer); target.setUint32(4, fileBytes - 8, true); target.setUint32(data.start - 4, newDataBytes, true);
  if (adoptSampleRate) {
    const formatOffset = fmt.start + (fmt.start > data.start ? newDataBytes - data.length : 0);
    target.setUint32(formatOffset + 4, rate, true); target.setUint32(formatOffset + 8, rate * align, true);
  }
  for (const { destination } of mapping) for (let i = 0; i < converted.endFrame; i++) {
    target.setInt16(data.start + (startFrame + i) * align + destination * 2, encodePcm16Sample(converted.channels[destination][i]), true);
  }
  return { bytes: output.buffer, startFrame, endFrame: startFrame + converted.endFrame };
}
