// Nodevision/ApplicationSystem/Instrumentation/client/ScopeWaveformDisplay.mjs
// This view plots calibrated samples with a bounded min/max envelope and explicit CSV export.

import { engineeringWaveformCsv } from '../EngineeringWaveform.mjs';
import { measureCursors, measureWaveform } from '../WaveformMeasurements.mjs';
import { createScopeSpectrumPanel } from './ScopeSpectrumPanel.mjs';

export function createScopeWaveformDisplay(document) {
  const el = id => document.getElementById(id), canvas = el('scope-waveform'), context = canvas.getContext('2d');
  const spectrum = createScopeSpectrumPanel(document);
  let waveform, zoom = 1, position = 0, cursors = [];
  function range() {
    const total = waveform.samples.length, count = Math.max(2, Math.ceil(total / zoom));
    const first = Math.min(total - 1, Math.floor(position * Math.max(0, total - count)));
    return [first, Math.min(total, first + count)];
  }
  function render() {
    if (!waveform) return;
    const [first, end] = range(), samples = waveform.samples, m = measureWaveform(waveform);
    const voltsPerDivision = Number(el('scope-voltage-scale').value);
    const scale = Number.isFinite(voltsPerDivision) && voltsPerDivision > 0 ? voltsPerDivision * 2 : Math.max(.1, Math.abs(m.min), Math.abs(m.max)) * 1.1;
    const width = canvas.width, height = canvas.height; let visibleMin = Infinity, visibleMax = -Infinity;
    context.clearRect(0, 0, width, height); context.strokeStyle = '#d0dce6'; context.lineWidth = 1;
    context.beginPath();
    for (let i = 0; i <= 10; i++) { const x = i * width / 10; context.moveTo(x, 0); context.lineTo(x, height); }
    for (let i = 0; i <= 4; i++) { const y = i * height / 4; context.moveTo(0, y); context.lineTo(width, y); }
    context.stroke(); context.strokeStyle = '#176082'; context.beginPath();
    for (let x = 0; x < width; x++) {
      const a = first + Math.floor(x * (end - first) / width), b = Math.min(end, Math.max(a + 1, first + Math.floor((x + 1) * (end - first) / width)));
      let low = Infinity, high = -Infinity;
      for (let i = a; i < b; i++) { low = Math.min(low, samples[i]); high = Math.max(high, samples[i]); }
      visibleMin = Math.min(visibleMin, low); visibleMax = Math.max(visibleMax, high);
      context.moveTo(x, height / 2 - high / scale * height / 2); context.lineTo(x, height / 2 - low / scale * height / 2);
    }
    context.stroke(); context.fillStyle = '#182336'; context.font = '12px sans-serif';
    context.fillText(`+${scale.toPrecision(4)} V`, 4, 13); context.fillText(`−${scale.toPrecision(4)} V`, 4, height - 4);
    const start = waveform.origin + first * waveform.interval, finish = waveform.origin + (end - 1) * waveform.interval;
    context.fillText(`${start.toPrecision(4)} s`, 100, height - 4); context.fillText(`${finish.toPrecision(4)} s`, width - 115, height - 4);
    if (start <= 0 && finish >= 0 && finish > start) { const x = -start / (finish - start) * width; context.strokeStyle = '#a25717'; context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke(); }
    const periodic = m.frequency === null ? 'frequency unavailable' : `${m.frequency.toPrecision(5)} Hz · duty ${m.dutyCycle === null ? 'unavailable' : `${(100 * m.dutyCycle).toFixed(2)}%`}`;
    el('scope-measurements').textContent = `Min ${m.min.toFixed(4)} V · Max ${m.max.toFixed(4)} V · Vpp ${m.peakToPeak.toFixed(4)} V · Mean ${m.mean.toFixed(4)} V · RMS ${m.rms.toFixed(4)} V · AC RMS ${m.acRms.toFixed(4)} V · ${periodic}`;
    el('scope-view').textContent = `${waveform.channel} · origin ${waveform.origin.toPrecision(5)} s · ${waveform.interval.toPrecision(5)} s/sample · ${(waveform.samples.length * waveform.interval).toPrecision(5)} s record · ${zoom.toFixed(1)}× zoom · ±${scale.toPrecision(4)} V · visible ${visibleMin.toPrecision(5)} to ${visibleMax.toPrecision(5)} V`;
  }
  canvas.addEventListener('click', event => {
    if (!waveform) return;
    const rect = canvas.getBoundingClientRect(), [first, end] = range();
    const index = Math.min(end - 1, Math.max(first, first + Math.round((event.clientX - rect.left) / rect.width * (end - first - 1))));
    if (cursors.length === 2) cursors = []; cursors.push(index);
    const time = waveform.origin + index * waveform.interval;
    el('scope-cursors').textContent = `Cursor ${cursors.length}: ${time.toPrecision(6)} s, ${waveform.samples[index].toPrecision(6)} V`;
    if (cursors.length === 2) { const delta = measureCursors(waveform, ...cursors); el('scope-cursors').textContent += ` · Δt ${delta.deltaTime.toPrecision(6)} s · ΔV ${delta.deltaVoltage.toPrecision(6)} V`; }
  });
  el('scope-voltage-scale').addEventListener('input', render);
  el('scope-fit').addEventListener('click', () => { zoom = 1; position = 0; render(); });
  el('scope-zoom').addEventListener('click', () => { zoom = Math.min(128, zoom * 2); render(); });
  el('scope-pan').addEventListener('input', event => { position = Number(event.target.value) / 100; render(); });
  el('scope-export').addEventListener('click', event => {
    if (!event.isTrusted || !waveform) return;
    if (!window.confirm('Export calibrated waveform data? A file saved to a shared location can be read by other applications and the ordinary Nodevision workspace.')) return;
    const url = URL.createObjectURL(new Blob([engineeringWaveformCsv(waveform)], { type: 'text/csv' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nodevision-waveform.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  return Object.freeze({ show(value) { waveform = value; spectrum.setWaveform(value); zoom = 1; position = 0; cursors = []; render(); } });
}
