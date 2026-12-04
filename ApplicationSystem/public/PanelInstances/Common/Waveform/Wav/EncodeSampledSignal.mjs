// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeSampledSignal.mjs
// This module converts a completed sampled-signal buffer into normalized PCM WAV data with an explicit mapping for physical units.

import { encodeWav } from './EncodeWav.mjs';

export function encodeSampledSignal(signal, { unitsPerFullScale } = {}) {
  if (!signal || !Array.isArray(signal.channels) || !Array.isArray(signal.channelIds) ||
      signal.channels.length !== signal.channelIds.length || !signal.channelIds.length ||
      signal.channelIds.some(id => typeof id !== 'string' || !id) || new Set(signal.channelIds).size !== signal.channelIds.length ||
      typeof signal.unit !== 'string') throw new TypeError('Invalid sampled signal');
  if (signal.frames !== undefined && (!Number.isSafeInteger(signal.frames) || signal.channels.some(channel => channel?.length !== signal.frames))) throw new TypeError('Sampled signal frame count mismatch');
  if (signal.unit === 'normalized') return encodeWav({ channels: signal.channels, sampleRate: signal.sampleRate });
  if (!Number.isFinite(unitsPerFullScale) || unitsPerFullScale <= 0) throw new TypeError('Explicit positive units per full scale required');
  // Validate and bound the unscaled input before allocating scaled channels.
  if (signal.channels.some(channel => !(channel instanceof Float32Array || channel instanceof Float64Array)) ||
      signal.channels.reduce((sum, channel) => sum + channel.length, 0) > 4_000_000) throw new RangeError('Invalid or oversized sampled signal');
  const channels = signal.channels.map(channel => Float64Array.from(channel, value => value / unitsPerFullScale));
  return encodeWav({ channels, sampleRate: signal.sampleRate });
}
