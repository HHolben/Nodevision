// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingResample.mjs
// This module converts uniformly timed recording samples with a low-pass windowed sinc filter for rate changes.

export function resampleRecording(input, sourceRate, targetRate) {
  if (!(input instanceof Float32Array || input instanceof Float64Array) || !Number.isFinite(sourceRate) || !Number.isFinite(targetRate) || sourceRate <= 0 || targetRate <= 0) throw new TypeError('Invalid resampling input');
  const ratio = sourceRate / targetRate;
  if (ratio > 16 || ratio < 1 / 16) throw new RangeError('Sample-rate conversion ratio exceeds supported range');
  for (const value of input) if (!Number.isFinite(value)) throw new RangeError('Samples must be finite');
  const scaledLength = input.length * targetRate;
  const length = Math.round(Number.isFinite(scaledLength) ? scaledLength / sourceRate : input.length / ratio);
  if (!Number.isSafeInteger(length) || length > 4_000_000) throw new RangeError('Converted recording exceeds sample limit');
  if (ratio === 1) return Float64Array.from(input);
  const output = new Float64Array(length), cutoff = Math.min(1, 1 / ratio), radius = Math.ceil(16 / cutoff);
  for (let i = 0; i < length; i++) {
    const position = i * ratio;
    let value = 0, weightSum = 0;
    for (let n = Math.ceil(position - radius); n <= Math.floor(position + radius); n++) {
      const distance = position - n, x = distance * cutoff;
      const sinc = Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / radius);
      const weight = cutoff * sinc * window;
      // Edge extension avoids fading a constant signal at the endpoints.
      value += input[Math.max(0, Math.min(input.length - 1, n))] * weight;
      weightSum += weight;
    }
    output[i] = value / weightSum;
  }
  return output;
}
