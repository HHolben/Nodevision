// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs
// This module serializes bounded planar normalized samples into interleaved little-endian uncompressed PCM WAV data without accessing audio hardware.

export const MAX_WAV_BYTES = 64 * 1024 * 1024;
const formats = Object.freeze({ pcm16: { bits: 16, bytes: 2 } });

export function encodePcm16Sample(sample) {
  if (!Number.isFinite(sample)) throw new RangeError('WAV samples must be finite');
  return Math.max(-32768, Math.min(32767, Math.round(sample * 32768)));
}

function writeTag(view, offset, tag) {
  for (let i = 0; i < tag.length; i++) view.setUint8(offset + i, tag.charCodeAt(i));
}

// The limit includes the header and bounds the allocation before any sample traversal.
export function encodeWav({ channels, sampleRate, format = 'pcm16' } = {}) {
  if (!Object.hasOwn(formats, format)) throw new TypeError('Unsupported WAV encoding');
  const spec = formats[format];
  if (!Array.isArray(channels) || channels.length < 1 || channels.length > 32 ||
      !channels.every(channel => channel instanceof Float32Array || channel instanceof Float64Array)) throw new TypeError('Expected 1 to 32 floating-point sample channels');
  const frames = channels[0].length;
  if (channels.some(channel => channel.length !== frames)) throw new TypeError('Sample channels must have equal frame counts');
  if (!Number.isSafeInteger(sampleRate) || sampleRate < 1 || sampleRate > 0xffffffff) throw new RangeError('Invalid WAV sample rate');
  const blockAlign = channels.length * spec.bytes, byteRate = sampleRate * blockAlign;
  const dataBytes = frames * blockAlign, fileBytes = 44 + dataBytes;
  if (byteRate > 0xffffffff || !Number.isSafeInteger(fileBytes) || fileBytes > MAX_WAV_BYTES || fileBytes - 8 > 0xffffffff) throw new RangeError('WAV file or byte rate exceeds supported limit');

  // Reject nonfinite values rather than silently encoding them as silence or clipping them.
  for (const channel of channels) for (const sample of channel) if (!Number.isFinite(sample)) throw new RangeError('WAV samples must be finite');
  const buffer = new ArrayBuffer(fileBytes), view = new DataView(buffer);
  writeTag(view, 0, 'RIFF'); view.setUint32(4, fileBytes - 8, true); writeTag(view, 8, 'WAVE');
  writeTag(view, 12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true); view.setUint16(32, blockAlign, true); view.setUint16(34, spec.bits, true);
  writeTag(view, 36, 'data'); view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let frame = 0; frame < frames; frame++) for (const channel of channels) {
    // Symmetric scaling preserves every decoded PCM16 code on a decode/encode round trip.
    const value = encodePcm16Sample(channel[frame]);
    view.setInt16(offset, value, true); offset += spec.bytes;
  }
  return buffer;
}
