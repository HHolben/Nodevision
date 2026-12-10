// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ScopeWavConversion.mjs
// This module converts synchronized engineering captures into bounded normalized PCM inputs without device access.
import { resampleRecording } from './RecordingResample.mjs';

export function convertScopeForWav(waves, { unitsPerFullScale, destinationRate, rateMode, synchronization } = {}) {
  if (!Array.isArray(waves) || !waves.length || waves.length > 32 || !Number.isFinite(unitsPerFullScale) || unitsPerFullScale <= 0 ||
      !Number.isSafeInteger(destinationRate) || destinationRate < 1 || !['preserve', 'resample'].includes(rateMode)) throw TypeError('Choose a positive voltage scale and an explicit WAV rate mode.');
  const first = waves[0], sourceRate = 1 / first.interval;
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || !Number.isFinite(first.origin) || !first.samples?.length || first.samples.length * waves.length > 4_000_000 ||
      waves.some(w => w.unit !== 'V' || !(w.samples instanceof Float32Array || w.samples instanceof Float64Array) || w.samples.length !== first.samples.length || w.interval !== first.interval || w.origin !== first.origin || typeof w.channel !== 'string' || !w.channel)) throw TypeError('Synchronized voltage waveforms with known timing are required.');
  if (waves.length > 1 && synchronization !== 'shared-acquisition') throw TypeError('Multichannel conversion requires a source-declared shared acquisition; matching timing alone does not establish synchronization.');
  const sameRate = first.interval === 1 / destinationRate || sourceRate === destinationRate;
  if (rateMode === 'preserve' && !sameRate) throw RangeError('Source and WAV rates differ; select resampling explicitly.');
  const effectiveRate = sameRate ? destinationRate : sourceRate, ratio = effectiveRate / destinationRate;
  if (ratio > 16 || ratio < 1 / 16) throw RangeError('Sample-rate conversion ratio is unsupported; export the calibrated acquisition record instead.');
  const projected = Math.round(first.samples.length * destinationRate / effectiveRate);
  if (!Number.isSafeInteger(projected) || projected < 1 || projected * waves.length > 4_000_000) throw RangeError('Converted capture exceeds the sample limit.');
  let peak = 0, sourcePeak = 0;
  const channels = waves.map(wave => {
    for (const value of wave.samples) {
      if (!Number.isFinite(value)) throw RangeError('Scope samples must be finite.');
      sourcePeak = Math.max(sourcePeak, Math.abs(value));
      if (Math.abs(value) > unitsPerFullScale) throw RangeError('Source exceeds the chosen voltage scale; choose a larger scale.');
    }
    const values = resampleRecording(wave.samples, effectiveRate, destinationRate);
    for (let i = 0; i < values.length; i++) {
      peak = Math.max(peak, Math.abs(values[i]));
      values[i] /= unitsPerFullScale;
      if (!Number.isFinite(values[i]) || Math.abs(values[i]) > 1) throw RangeError('Conversion would clip; choose a larger voltage scale.');
    }
    return values;
  });
  return { recording: { channels, sampleRate: destinationRate, unit: 'normalized' }, metadata: {
    version: 1, kind: 'nodevision.scope-wav-conversion', channels: waves.map(w => ({ channel: w.channel, calibration: w.metadata })),
    units: 'V', synchronization: waves.length > 1 ? 'source-declared shared acquisition' : 'single channel', sourceSampleRate: sourceRate, sourceSampleInterval: first.interval, sourceTimeOrigin: first.origin, sourceFrames: first.samples.length,
    destinationSampleRate: destinationRate, destinationFrames: projected, unitsPerFullScale, rateMode,
    resampling: sameRate ? 'none' : 'windowed-sinc low-pass, radius 16/cutoff, edge extension',
    sourcePeak, peakAfterResampling: peak, clipping: false, pcm: 'signed PCM16, round(normalized * 32768), clamp positive full scale to 32767'
  } };
}
