// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalBuffer.mjs
// This module collects bounded, uniformly timed sampled-signal blocks without opening or authorizing any peripheral.

export function createSampledSignalBuffer({ sampleRate, channelIds, unit, mode, timing, maxValues = 4_000_000 } = {}) {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !Array.isArray(channelIds) || !channelIds.length ||
      channelIds.length > 32 || channelIds.some(id => typeof id !== 'string' || !id) || new Set(channelIds).size !== channelIds.length ||
      typeof unit !== 'string' || !['continuous', 'finite'].includes(mode) || !Number.isSafeInteger(maxValues) || maxValues < channelIds.length || maxValues > 4_000_000) {
    throw new TypeError('Invalid sampled-signal configuration');
  }
  let frames = 0, closed = false;
  const chunks = [];
  return Object.freeze({
    // A gap requires an explicit future policy; never join discontinuous captures silently.
    append({ channels, startFrame, discontinuity = false, droppedSamples = 0 }) {
      if (closed) throw new Error('Sampled-signal buffer is closed');
      if (discontinuity || droppedSamples || startFrame !== frames) throw new Error('Discontinuous sampled signal cannot be concatenated');
      if (!Array.isArray(channels) || channels.length !== channelIds.length || !channels.every(a => a instanceof Float32Array || a instanceof Float64Array)) throw new TypeError('Invalid sampled-signal channels');
      const count = channels[0].length;
      if (!count || channels.some(a => a.length !== count)) throw new TypeError('Sampled-signal channels must have equal nonzero lengths');
      if ((frames + count) * channelIds.length > maxValues) throw new RangeError('Recording sample limit reached');
      for (const channel of channels) for (const value of channel) if (!Number.isFinite(value)) throw new RangeError('Samples must be finite');
      chunks.push(channels.map(a => a.slice()));
      frames += count;
    },
    finish() {
      if (closed) throw new Error('Sampled-signal buffer is closed');
      closed = true;
      const channels = channelIds.map(() => new Float64Array(frames));
      let offset = 0;
      for (const chunk of chunks) { chunk.forEach((data, index) => channels[index].set(data, offset)); offset += chunk[0].length; }
      chunks.length = 0;
      return { sampleRate, channelIds: [...channelIds], unit, mode, channels, frames, ...(timing ? { timing: { ...timing } } : {}) };
    },
    discard() { closed = true; chunks.length = 0; frames = 0; },
    get frames() { return frames; }
  });
}
