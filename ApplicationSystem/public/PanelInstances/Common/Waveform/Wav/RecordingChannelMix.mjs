// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingChannelMix.mjs
// This module performs an explicitly reviewed equal-weight stereo-to-mono recording conversion.
export function mixStereoToMono(recording) {
  const channels = recording?.channels;
  if (recording?.unit !== 'normalized' || !Array.isArray(channels) || channels.length !== 2 || channels.some(value => !(value instanceof Float32Array || value instanceof Float64Array)) || !channels[0].length || channels[0].length !== channels[1].length) throw TypeError('Stereo normalized samples are required for mono conversion.');
  const mono = new Float64Array(channels[0].length);
  for (let i = 0; i < mono.length; i++) {
    const left = channels[0][i], right = channels[1][i];
    if (!Number.isFinite(left) || !Number.isFinite(right) || Math.abs(left) > 1 || Math.abs(right) > 1) throw RangeError('Stereo input is nonfinite or exceeds full scale.');
    mono[i] = (left + right) / 2;
  }
  return { ...recording, channels: [mono], channelIds: ['stereo-average'] };
}

export function selectStereoChannel(recording, index) {
  const channels = recording?.channels;
  if (![0, 1].includes(index) || recording?.unit !== 'normalized' || !Array.isArray(channels) || channels.length !== 2 || channels.some(value => !(value instanceof Float32Array || value instanceof Float64Array)) || !channels[0].length || channels[0].length !== channels[1].length) throw TypeError('Stereo normalized samples are required for channel selection.');
  for (const channel of channels) for (const sample of channel) if (!Number.isFinite(sample) || Math.abs(sample) > 1) throw RangeError('Stereo input is nonfinite or exceeds full scale.');
  return { ...recording, channels: [channels[index].slice()], channelIds: [recording.channelIds?.[index] || `stereo-input-${index + 1}`] };
}
