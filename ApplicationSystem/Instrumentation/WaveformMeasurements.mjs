// Nodevision/ApplicationSystem/Instrumentation/WaveformMeasurements.mjs
// Measurements use calibrated samples; periodic results require two complete rising-edge cycles.

export function measureWaveform(waveform) {
  const samples = waveform?.samples, dt = waveform?.interval;
  if (!(samples instanceof Float64Array) || !samples.length || !Number.isFinite(dt) || dt <= 0) throw TypeError('Invalid engineering waveform.');
  let min = Infinity, max = -Infinity, sum = 0, squares = 0;
  for (const value of samples) {
    if (!Number.isFinite(value)) throw TypeError('Non-finite waveform sample.');
    min = Math.min(min, value); max = Math.max(max, value); sum += value; squares += value * value;
  }
  if (!Number.isFinite(sum) || !Number.isFinite(squares) || !Number.isFinite(max - min)) throw RangeError('Waveform magnitude exceeds measurement range.');
  const mean = sum / samples.length, rms = Math.sqrt(squares / samples.length);
  let acSquares = 0;
  for (const value of samples) acSquares += (value - mean) ** 2;
  const crossings = [], falling = [], threshold = (min + max) / 2;
  if (max > min) for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (a < threshold && b >= threshold) crossings.push((i - 1 + (threshold - a) / (b - a)) * dt);
    if (a >= threshold && b < threshold) falling.push((i - 1 + (threshold - a) / (b - a)) * dt);
  }
  let period = null, frequency = null, dutyCycle = null;
  if (crossings.length >= 3) {
    const periods = crossings.slice(1).map((value, index) => value - crossings[index]);
    const average = periods.reduce((a, b) => a + b, 0) / periods.length;
    if (periods.every(value => Math.abs(value - average) <= Math.max(2 * dt, average * 0.05))) {
      period = average; frequency = 1 / average;
      const durations = periods.map((value, index) => {
        const fall = falling.find(t => t > crossings[index] && t < crossings[index + 1]);
        return fall === undefined ? null : (fall - crossings[index]) / value;
      });
      if (durations.every(value => value !== null)) dutyCycle = durations.reduce((a, b) => a + b, 0) / durations.length;
    }
  }
  return Object.freeze({ min, max, peakToPeak: max - min, mean, rms, acRms: Math.sqrt(acSquares / samples.length), period, frequency, dutyCycle });
}

export function measureCursors(waveform, first, second) {
  const samples = waveform?.samples;
  if (!(samples instanceof Float64Array) || ![first, second].every(index => Number.isInteger(index) && index >= 0 && index < samples.length)) throw RangeError('Invalid waveform cursor.');
  return Object.freeze({ deltaTime: (second - first) * waveform.interval, deltaVoltage: samples[second] - samples[first] });
}
