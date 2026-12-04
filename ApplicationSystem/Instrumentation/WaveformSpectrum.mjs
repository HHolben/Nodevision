// Nodevision/ApplicationSystem/Instrumentation/WaveformSpectrum.mjs
// This bounded radix-2 transform reports one-sided peak amplitudes corrected for window coherent gain.

export function analyzeWaveformSpectrum(waveform, { window = 'hann', removeMean = true, maxSamples = 65536 } = {}) {
  const samples = waveform?.samples, interval = waveform?.interval;
  if (!(samples instanceof Float64Array) || !Number.isFinite(interval) || interval <= 0 || !Number.isFinite(1 / interval) || !['hann', 'rectangular'].includes(window) || typeof removeMean !== 'boolean' || !Number.isSafeInteger(maxSamples) || maxSamples < 16 || maxSamples > 65536 || samples.length < 16) throw TypeError('Invalid spectrum input.');
  const count = 2 ** Math.floor(Math.log2(Math.min(samples.length, maxSamples)));
  const real = new Float64Array(count), imaginary = new Float64Array(count);
  let mean = 0, gain = 0;
  for (let i = 0; i < count; i++) { if (!Number.isFinite(samples[i])) throw TypeError('Non-finite spectrum sample.'); mean += samples[i] / count; }
  if (!removeMean) mean = 0;
  for (let i = 0; i < count; i++) {
    const weight = window === 'hann' ? .5 - .5 * Math.cos(2 * Math.PI * i / count) : 1;
    gain += weight; real[i] = (samples[i] - mean) * weight;
  }
  for (let i = 1, j = 0; i < count; i++) {
    let bit = count >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const value = real[i]; real[i] = real[j]; real[j] = value; }
  }
  for (let width = 2; width <= count; width *= 2) {
    const half = width / 2, angle = -2 * Math.PI / width;
    for (let start = 0; start < count; start += width) for (let j = 0; j < half; j++) {
      const cosine = Math.cos(angle * j), sine = Math.sin(angle * j), a = start + j, b = a + half;
      const re = real[b] * cosine - imaginary[b] * sine, im = real[b] * sine + imaginary[b] * cosine;
      real[b] = real[a] - re; imaginary[b] = imaginary[a] - im; real[a] += re; imaginary[a] += im;
    }
  }
  const magnitude = new Float64Array(count / 2 + 1), resolutionHz = 1 / (interval * count);
  let peak = 1;
  for (let i = 0; i < magnitude.length; i++) {
    magnitude[i] = Math.hypot(real[i], imaginary[i]) / gain * (i === 0 || i === count / 2 ? 1 : 2);
    if (!Number.isFinite(magnitude[i])) throw RangeError('Spectrum magnitude exceeds numerical range.');
    if (i > 1 && magnitude[i] > magnitude[peak]) peak = i;
  }
  const dominant = magnitude[peak] > 0 ? Object.freeze({ bin: peak, frequencyHz: peak * resolutionHz, peakVolts: magnitude[peak] }) : null;
  return Object.freeze({ magnitude, resolutionHz, nyquistHz: 1 / (2 * interval), count, originalCount: samples.length, window, removeMean, dominant });
}
