// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/ExportCsv.mjs
// This module exports original calibrated channels or effective transformed signals on an exactly shared time grid without display offsets or resampling.
import { channelPhysical } from '../Channel.mjs';
import { createTransformedSignal } from '../Layers/WaveformTransform.mjs';
const numberText = value => Object.is(value, -0) ? '-0' : String(value);
const escape = value => { const text = String(value); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
export function exportWaveformCsv(entries, { mode = 'original' } = {}) {
  if (!Array.isArray(entries) || !entries.length || !['original', 'effective'].includes(mode)) throw new Error('Choose channels and an export mode');
  const signals = entries.map(entry => {
    const channel = entry.channel; if (!channel) throw new Error('Missing waveform channel');
    const signal = mode === 'effective' ? createTransformedSignal(channel, entry.source, entry.transform) : null;
    return { name: entry.name || channel.name || channel.id, unit: channel.calibration.unit, count: channel.count,
      origin: signal?.origin ?? channel.timing.origin, interval: signal?.interval ?? channel.timing.interval,
      sample: i => signal ? signal.sample(i) : channelPhysical(channel, i) };
  });
  const first = signals[0];
  if (signals.some(s => s.count !== first.count || s.origin !== first.origin || s.interval !== first.interval)) throw new Error('Selected signals have incompatible sample grids; export separately');
  const used = new Set(), headers = signals.map((s, i) => { const base = `${s.name}${s.unit ? ` (${s.unit})` : ''}`; let value = base, n = 2; while (used.has(value) || value === 'Time (s)') value = `${base} [${n++}]`; used.add(value); return value; });
  const rows = [`Time (s),${headers.map(escape).join(',')}`];
  let previous;
  for (let i = 0; i < first.count; i++) { const time = first.origin + i * first.interval; if (!Number.isFinite(time) || (i && time <= previous)) throw new Error('Sample times cannot be represented distinctly'); previous = time; rows.push([numberText(time), ...signals.map(signal => numberText(signal.sample(i)))].join(',')); }
  return rows.join('\n') + '\n';
}
