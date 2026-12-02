// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingEdit.mjs
// This module applies one bounded sampled-signal overwrite or append to normalized waveform channels with explicit mapping and amplitude conversion.

import { resampleRecording } from './RecordingResample.mjs';

export function applyRecording({ channels, sampleRate }, recording, { startFrame, mode = 'overwrite', mapping, unitsPerFullScale } = {}) {
  if (!Array.isArray(channels) || !channels.length || channels.length > 32 || !channels.every(c => c instanceof Float32Array || c instanceof Float64Array) || channels.some(c => c.length !== channels[0].length) || !Number.isFinite(sampleRate) || sampleRate <= 0) throw new TypeError('Invalid destination waveform');
  if (!recording || !Array.isArray(recording.channels) || !recording.channels.length || recording.channels.some(c => c.length !== recording.channels[0].length) || !recording.channels[0].length) throw new TypeError('Invalid recording');
  if (!['overwrite', 'append'].includes(mode)) throw new TypeError('Invalid recording mode');
  if (mode === 'append') startFrame = channels[0].length;
  if (!Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > channels[0].length) throw new RangeError('Invalid recording start');
  if (!Array.isArray(mapping) || !mapping.length) throw new TypeError('Explicit channel mapping required');
  const destinations = new Set();
  for (const { source, destination } of mapping) {
    if (!Number.isInteger(source) || source < 0 || source >= recording.channels.length || !Number.isInteger(destination) || destination < 0 || destination >= channels.length || destinations.has(destination)) throw new TypeError('Invalid channel mapping');
    destinations.add(destination);
  }
  const scale = recording.unit === 'normalized' ? 1 : unitsPerFullScale;
  if (!Number.isFinite(scale) || scale <= 0) throw new TypeError('Explicit positive units per full scale required');
  if (!Number.isFinite(recording.sampleRate) || recording.sampleRate <= 0) throw new TypeError('Invalid recording sample rate');
  const projectedFrames = Math.round(recording.channels[0].length * sampleRate / recording.sampleRate);
  if (!Number.isSafeInteger(projectedFrames) || !projectedFrames || Math.max(channels[0].length, startFrame + projectedFrames) * channels.length > 4_000_000 || projectedFrames * mapping.length > 4_000_000) throw new RangeError('Edited waveform exceeds sample limit');
  const converted = mapping.map(({ source }) => resampleRecording(recording.channels[source], recording.sampleRate, sampleRate));
  const end = startFrame + converted[0].length, length = Math.max(channels[0].length, end);
  if (length * channels.length > 4_000_000) throw new RangeError('Edited waveform exceeds sample limit');
  for (const samples of converted) for (const value of samples) if (!Number.isFinite(value / scale) || Math.abs(value / scale) > 1) throw new RangeError('Recording would clip; adjust amplitude mapping');
  const output = channels.map(channel => { const result = new Float64Array(length); result.set(channel); return result; });
  mapping.forEach(({ destination }, index) => {
    const samples = converted[index];
    for (let i = 0; i < samples.length; i++) output[destination][startFrame + i] = samples[i] / scale;
  });
  return { sampleRate, channels: output, startFrame, endFrame: end };
}
