// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalContract.mjs
// This module validates immutable acquisition configuration and ordered sampled-signal batches independently of hardware transports.

export function validateAcquisitionConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['sampleRate', 'channelIds', 'unit', 'mode', 'maxFrames', 'encoding', 'timing'].includes(key))) throw new TypeError('Invalid sampled-signal acquisition configuration');
  const { sampleRate, channelIds, unit, mode, maxFrames, encoding = 'float32', timing } = input || {};
  const engineering = timing !== undefined;
  if (engineering && (!timing || typeof timing !== 'object' || Array.isArray(timing) || Object.keys(timing).some(key => !['interval', 'origin'].includes(key)) || !Number.isFinite(timing.interval) || timing.interval <= 0 || !Number.isFinite(timing.origin) || !Number.isFinite(1 / timing.interval) || Math.abs(sampleRate * timing.interval - 1) > Number.EPSILON || unit !== 'V' || mode !== 'finite' || encoding !== 'float64' || !Number.isFinite(timing.origin + (maxFrames - 1) * timing.interval))) throw new TypeError('Invalid engineering acquisition timing');
  if ((engineering ? !Number.isFinite(sampleRate) || sampleRate <= 0 || sampleRate > 1e12 : !Number.isSafeInteger(sampleRate) || sampleRate < 1 || sampleRate > 768000) || !Array.isArray(channelIds) || !channelIds.length || channelIds.length > 32 ||
      channelIds.some(id => typeof id !== 'string' || !id || id.length > 128) || new Set(channelIds).size !== channelIds.length ||
      typeof unit !== 'string' || !unit || unit.length > 64 || !['continuous', 'finite'].includes(mode) || !['float32', 'float64'].includes(encoding) ||
      !Number.isSafeInteger(maxFrames) || maxFrames < 1 || maxFrames * channelIds.length > 4_000_000) throw new TypeError('Invalid sampled-signal acquisition configuration');
  return Object.freeze({ sampleRate, channelIds: Object.freeze([...channelIds]), unit, mode, maxFrames, encoding, ...(engineering ? { timing: Object.freeze({ interval: timing.interval, origin: timing.origin }) } : {}) });
}

// Batch offsets use source frames, not host arrival time; gaps are never joined silently.
export function validateSampleBatch(batch, config, sequence, frames) {
  if (batch?.timestamp !== undefined || batch?.acquisitionTimestamp !== undefined || batch?.calibration !== undefined) throw new Error('Timestamped or calibrated batches are not yet supported');
  if (!batch || typeof batch !== 'object' || Object.keys(batch).some(key => !['sequence', 'startFrame', 'sampleRate', 'unit', 'encoding', 'channelIds', 'channels', 'discontinuity', 'droppedSamples'].includes(key)) ||
      (batch.discontinuity !== undefined && typeof batch.discontinuity !== 'boolean') || (batch.droppedSamples !== undefined && (!Number.isSafeInteger(batch.droppedSamples) || batch.droppedSamples < 0))) throw new TypeError('Invalid sample batch metadata');
  if (!batch || batch.sequence !== sequence || batch.startFrame !== frames || batch.sampleRate !== config.sampleRate || batch.unit !== config.unit || batch.encoding !== config.encoding ||
      !Array.isArray(batch.channelIds) || batch.channelIds.length !== config.channelIds.length || batch.channelIds.some((id, i) => id !== config.channelIds[i]) ||
      batch.discontinuity || batch.droppedSamples || !Array.isArray(batch.channels) || batch.channels.length !== config.channelIds.length) throw new Error('Invalid, discontinuous, or out-of-order sample batch');
  const Type = config.encoding === 'float32' ? Float32Array : Float64Array;
  if (!batch.channels.every(channel => channel instanceof Type) || !batch.channels[0].length || batch.channels.some(channel => channel.length !== batch.channels[0].length)) throw new TypeError('Invalid sample batch channels');
  if (frames + batch.channels[0].length > config.maxFrames) throw new RangeError('Acquisition capacity exceeded');
  return batch.channels;
}
