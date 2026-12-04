// Nodevision/ApplicationSystem/Instrumentation/client/ScopeSpectrumPanel.mjs
// This optional analysis consumes the acquired calibrated waveform without changing its samples.

import { analyzeWaveformSpectrum } from '../WaveformSpectrum.mjs';

export function createScopeSpectrumPanel(document) {
  const el = id => document.getElementById(id), canvas = el('scope-spectrum'), context = canvas.getContext('2d');
  let waveform;
  el('scope-analyze-spectrum').addEventListener('click', () => {
    try {
      if (!waveform) throw Error('Acquire a waveform before spectrum analysis.');
      const spectrum = analyzeWaveformSpectrum(waveform, { window: el('scope-spectrum-window').value });
      const { magnitude, dominant } = spectrum, width = canvas.width, height = canvas.height;
      context.clearRect(0, 0, width, height); context.strokeStyle = '#176082'; context.beginPath();
      const scale = Math.max(...magnitude.subarray(0, Math.min(magnitude.length, 4096)), dominant?.peakVolts || 0, 1e-15);
      for (let x = 0; x < width; x++) {
        const first = Math.floor(x * magnitude.length / width), end = Math.min(magnitude.length, Math.max(first + 1, Math.floor((x + 1) * magnitude.length / width)));
        let peak = 0; for (let i = first; i < end; i++) peak = Math.max(peak, magnitude[i]);
        context.moveTo(x, height); context.lineTo(x, height - peak / scale * (height - 8));
      }
      context.stroke();
      el('scope-spectrum-info').textContent = `${spectrum.count} of ${spectrum.originalCount} samples · ${spectrum.window} window · ${spectrum.resolutionHz.toPrecision(5)} Hz/bin · Nyquist ${spectrum.nyquistHz.toPrecision(5)} Hz · ${dominant ? `dominant ${dominant.frequencyHz.toPrecision(6)} Hz · ${dominant.peakVolts.toPrecision(5)} V peak` : 'no AC peak'} · mean removed`;
    } catch (error) { el('scope-spectrum-info').textContent = error.message || 'Spectrum analysis failed.'; }
  });
  return Object.freeze({ setWaveform(value) { waveform = value; context.clearRect(0, 0, canvas.width, canvas.height); el('scope-spectrum-info').textContent = 'Analyze the current capture to see its spectrum.'; } });
}
