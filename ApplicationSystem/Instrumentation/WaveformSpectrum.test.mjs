// Nodevision/ApplicationSystem/Instrumentation/WaveformSpectrum.test.mjs
// Coherent sine and square signals supply independently known one-sided spectral amplitudes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngineeringWaveform } from './EngineeringWaveform.mjs';
import { analyzeWaveformSpectrum } from './WaveformSpectrum.mjs';
const waveform = fn => createEngineeringWaveform({ samples: Float64Array.from({ length: 1024 }, (_, i) => fn(i)), interval: 1 / 102400, channel: 'CH1' });
test('coherent 1 kHz sine retains frequency and peak-voltage amplitude in both windows', () => {
  for (const window of ['hann', 'rectangular']) {
    const spectrum = analyzeWaveformSpectrum(waveform(i => 3 + Math.sin(2 * Math.PI * 10 * i / 1024)), { window });
    assert.equal(spectrum.resolutionHz, 100); assert.equal(spectrum.dominant.frequencyHz, 1000);
    assert.ok(Math.abs(spectrum.dominant.peakVolts - 1) < 1e-12);
  }
});
test('square-wave fundamental and third harmonic have expected amplitudes', () => {
  const spectrum = analyzeWaveformSpectrum(waveform(i => Math.sin(2 * Math.PI * 8 * (i + .25) / 1024) >= 0 ? 1 : -1), { window: 'rectangular' });
  assert.ok(Math.abs(spectrum.magnitude[8] - 4 / Math.PI) < .002);
  assert.ok(Math.abs(spectrum.magnitude[24] - 4 / (3 * Math.PI)) < .002);
});
test('DC removal, non-power-of-two truncation and input limits are explicit', () => {
  const dc = analyzeWaveformSpectrum(waveform(() => 2)); assert.equal(dc.dominant, null); assert.equal(dc.magnitude[0], 0);
  const short = createEngineeringWaveform({ samples: new Float64Array(1000), interval: .001, channel: 'CH1' });
  assert.equal(analyzeWaveformSpectrum(short).count, 512);
  assert.throws(() => analyzeWaveformSpectrum(short, { window: 'other' }));
  assert.throws(() => analyzeWaveformSpectrum({ samples: new Float64Array(16), interval: Number.MIN_VALUE }));
});
