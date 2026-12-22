// Pure, bounded conversion for a reviewed output proposal. The source array is
// never modified; resampling is performed only when explicitly requested.
function lowPassSample(samples, at, ratio) {
  // Windowed sinc, cutoff below the new Nyquist frequency. The source is
  // extended with its edge samples, and the kernel is normalized for DC.
  const cutoff = ratio * 0.94, radius = Math.ceil(16 / cutoff);
  let total = 0, weightSum = 0;
  for (let i = Math.ceil(at - radius); i <= Math.floor(at + radius); i++) {
    const distance = at - i, x = Math.PI * distance * cutoff;
    const sinc = x === 0 ? 1 : Math.sin(x) / x;
    const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / radius);
    const weight = cutoff * sinc * window;
    total += samples[Math.max(0, Math.min(samples.length - 1, i))] * weight;
    weightSum += weight;
  }
  return total / weightSum;
}
export function prepareSignalOutput({ samples, sourceRate, sampleRate = sourceRate, sourceUnit = 'normalized', vpp, voltageScale = 1, offset = 0, allowResample = false, capabilities }) {
  if (!(samples instanceof Float32Array || samples instanceof Float64Array) || !samples.length) throw Error('A non-empty source channel is required.');
  if (!['normalized','V'].includes(sourceUnit) || ![sourceRate, sampleRate, offset, voltageScale].every(Number.isFinite) || sourceRate <= 0 || sampleRate < capabilities.minSampleRate || sampleRate > capabilities.maxSampleRate || (sourceUnit === 'normalized' && (!Number.isFinite(vpp) || vpp < 0 || vpp > capabilities.maxVpp))) throw Error('Requested output settings exceed generator capabilities.');
  if (sourceUnit === 'normalized' && (offset - vpp / 2 < capabilities.minVoltage || offset + vpp / 2 > capabilities.maxVoltage)) throw Error('The proposed voltage exceeds generator limits; no clipping was applied.');
  if (sampleRate !== sourceRate && !allowResample) throw Error('Changing sample rate requires explicit resampling approval.');
  if (sampleRate / sourceRate < 1 / 128) throw Error('The requested downsampling ratio is too large for this conversion; choose a shorter interval or a higher rate.');
  if (samples.some(value => !Number.isFinite(value) || (sourceUnit === 'normalized' && Math.abs(value) > 1))) throw Error('The source exceeds normalized full scale or contains invalid samples; no clipping was applied.');
  const count = sampleRate === sourceRate ? samples.length : Math.round(samples.length * sampleRate / sourceRate);
  if (!Number.isSafeInteger(count) || count < 1 || count > capabilities.maxSamples) throw Error('The waveform exceeds generator memory; choose a shorter interval.');
  const values = new Float64Array(count), quantized = new Float64Array(count), step = (capabilities.maxVoltage - capabilities.minVoltage) / (2 ** capabilities.bits - 1);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < count; i++) {
    const at = i * sourceRate / sampleRate, left = Math.min(samples.length - 1, Math.floor(at)), right = Math.min(samples.length - 1, left + 1), fraction = at - left;
    const a = samples[left], b = samples[right];
    if (![a, b].every(Number.isFinite) || (sourceUnit === 'normalized' && (Math.abs(a) > 1 || Math.abs(b) > 1))) throw Error('The source exceeds normalized full scale; no clipping was applied.');
    const sample = sampleRate < sourceRate ? lowPassSample(samples, at, sampleRate / sourceRate) : a + (b - a) * fraction;
    if (sourceUnit === 'normalized' && Math.abs(sample) > 1 + 1e-12) throw Error('Resampling would exceed normalized full scale; reduce the input level or choose another interval. No clipping was applied.');
    const voltage = offset + (sourceUnit === 'normalized' ? vpp / 2 : voltageScale) * sample;
    if (voltage < capabilities.minVoltage || voltage > capabilities.maxVoltage) throw Error('The proposed voltage exceeds generator limits; no clipping was applied.');
    values[i] = voltage; quantized[i] = capabilities.minVoltage + Math.round((voltage - capabilities.minVoltage) / step) * step;
    min = Math.min(min, voltage); max = Math.max(max, voltage);
  }
  if (max - min > capabilities.maxVpp) throw Error('The proposed peak-to-peak voltage exceeds generator limits.');
  return Object.freeze({ values, quantized, sampleRate, sourceRate, sourceUnit, voltageScale, samples: count, min, max, peakToPeak: max - min, requestedVpp: vpp, offset, duration: count / sampleRate, repetitionHz: sampleRate / count, quantizationStep: step, resampled: sampleRate !== sourceRate });
}
