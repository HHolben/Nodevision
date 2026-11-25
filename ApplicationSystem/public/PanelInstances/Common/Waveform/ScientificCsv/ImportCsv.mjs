// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/ImportCsv.mjs
// This module imports explicitly configured scientific CSV columns into the shared waveform document while validating timing and preserving raw numerical values.
import { delimitedRows } from './DelimitedRows.mjs';
import { finiteNumber, suppliedTiming, timeUnits, validateTimePoint } from './CsvTiming.mjs';
import { createChannel } from '../Channel.mjs';
import { createDocument } from '../Document.mjs';
export function importWaveformCsv(text, config = {}) {
  const { delimiter = ',', startRow = 1, timeColumn = null, signals = [], filename = 'waveform.csv' } = config;
  if (!Number.isSafeInteger(startRow) || startRow < 1 || !signals.length || !Array.isArray(signals)) throw new Error('Select a starting row and at least one signal column');
  const indexes = signals.map(s => s.column);
  if (indexes.some(i => !Number.isSafeInteger(i) || i < 0) || new Set(indexes).size !== indexes.length || (timeColumn !== null && (!Number.isSafeInteger(timeColumn) || timeColumn < 0 || indexes.includes(timeColumn)))) throw new Error('Invalid or duplicate column selection');
  const unitScale = timeUnits[config.timeUnit || 's']; if (!unitScale) throw new Error('Invalid time unit');
  let count = 0, origin, interval, previous, tolerance = 0, header = null;
  if (timeColumn === null) ({ interval, origin } = suppliedTiming(config));
  for (const { row, line } of delimitedRows(text, delimiter)) {
    if (line < startRow) { if (config.header && line === startRow - 1) header = row; continue; }
    for (const index of indexes) finiteNumber(row[index], line, index);
    if (timeColumn !== null) {
      const time = finiteNumber(row[timeColumn], line, timeColumn) * unitScale;
      if (!Number.isFinite(time)) throw new Error(`Row ${line}: timestamp overflows`);
      if (!count) { origin = time; if (Math.abs(origin) >= 1e8) throw new Error(`Row ${line}: time origin may be an absolute timestamp; convert it to relative seconds before import`); }
      else if (time <= previous) throw new Error(`Row ${line}: timestamps must be strictly increasing`);
      previous = time;
    }
    count++;
  }
  if (!count) throw new Error('No waveform samples found');
  if (timeColumn !== null && count < 2) { const supplied = suppliedTiming(config); interval = supplied.interval; }
  else if (timeColumn !== null) interval = (previous - origin) / (count - 1);
  if (!Number.isFinite(interval) || interval <= 0 || !Number.isFinite(1 / interval) || origin + interval <= origin) throw new Error('Sample interval cannot be represented');
  const buffers = signals.map(() => new Float64Array(count)); let index = 0;
  for (const { row, line } of delimitedRows(text, delimiter)) if (line >= startRow) {
    if (timeColumn !== null) tolerance = Math.max(tolerance, validateTimePoint(finiteNumber(row[timeColumn], line, timeColumn) * unitScale, origin, interval, index, line));
    for (let c = 0; c < signals.length; c++) buffers[c][index] = finiteNumber(row[indexes[c]], line, indexes[c]); index++;
  }
  const channels = signals.map((s, i) => createChannel({ id: `channel-${i + 1}`, name: s.name || header?.[s.column] || `Channel ${i + 1}`, samples: buffers[i], ownership: 'transfer', timing: { interval, origin }, calibration: { multiplier: s.scale ?? 1, physicalOffset: s.offset ?? 0, unit: s.unit ?? '' }, metadata: { column: s.column } }));
  return createDocument({ id: filename, title: filename, channels, provenance: { sourceType: 'file', sourceFormat: 'CSV', filename }, metadata: { delimiter, startRow, timeColumn, timeUnit: config.timeUnit || 's', timingMode: timeColumn === null ? 'supplied' : 'explicit', timingToleranceSeconds: tolerance, samples: count } });
}
