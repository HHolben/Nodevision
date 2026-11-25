// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/CsvImportControls.mjs
// This module builds explicit scientific CSV import configuration fields and converts user-selected column and timing settings into adapter input.
export function createCsvImportControls(host, text, filename) {
  const form = document.createElement('div'); form.dataset.csvWaveformConfig = ''; form.style.cssText = 'padding:8px;border:1px solid #888;overflow:auto;max-height:65vh';
  const title = document.createElement('strong'); title.textContent = `Open ${filename} as waveform`; form.append(title);
  const intro = document.createElement('p'); intro.textContent = 'Configure the source file as loaded, then analyze before opening. Columns and data row are numbered from 1; time column 0 means supplied timing.'; form.append(intro);
  const preview = document.createElement('pre'); preview.textContent = text.slice(0, 1800); preview.style.cssText = 'max-height:8em;overflow:auto'; form.append(preview);
  const fields = {};
  function field(key, label, value, type = 'text') { const row = document.createElement('label'), input = document.createElement('input'); row.textContent = `${label} `; input.type = type; input.value = value; input.dataset.csvWaveformField = key; row.append(input); form.append(row, document.createElement('br')); fields[key] = input; }
  field('delimiter', 'Delimiter (comma, semicolon, or tab)', ','); field('header', 'Header before data (yes/no)', 'yes'); field('startRow', 'First data row', '2', 'number');
  field('timeColumn', 'Time column (0 if absent)', '1', 'number'); field('signals', 'Signal columns (comma-separated)', '2'); field('timeUnit', 'Time unit (s/ms/us/ns)', 's');
  field('sampleRate', 'Sample rate in samples/second (if no time column)', ''); field('sampleInterval', 'Sample interval (if no time column)', ''); field('intervalUnit', 'Interval unit (s/ms/us/ns)', 's');
  field('origin', 'Supplied time origin (seconds)', '0'); field('units', 'Signal units, comma-separated (blank is dimensionless)', ''); field('names', 'Channel names, comma-separated (blank uses headers)', '');
  field('scales', 'Calibration multipliers, comma-separated (blank = 1)', ''); field('offsets', 'Calibration offsets, comma-separated (blank = 0)', '');
  host.append(form);
  const values = key => fields[key].value.split(',').map(value => value.trim());
  function config() {
    const cols = values('signals').map(value => { if (!/^\d+$/.test(value) || Number(value) < 1) throw new Error('Signal columns must be positive whole numbers'); return Number(value) - 1; });
    const time = Number(fields.timeColumn.value), startRow = Number(fields.startRow.value); if (!Number.isSafeInteger(time) || time < 0) throw new Error('Time column must be 0 or a positive whole number');
    if (!['yes', 'no'].includes(fields.header.value.trim().toLowerCase())) throw new Error('Header must be yes or no');
    const units = values('units'), names = values('names'), scales = values('scales'), offsets = values('offsets');
    const numeric = (array, i, fallback) => { const raw = array[i] ?? ''; if (!raw) return fallback; const n = Number(raw); if (!Number.isFinite(n)) throw new Error('Calibration values must be finite'); return n; };
    return { filename, delimiter: fields.delimiter.value === 'tab' ? '\t' : fields.delimiter.value, header: fields.header.value.trim().toLowerCase() === 'yes', startRow, timeColumn: time ? time - 1 : null, timeUnit: fields.timeUnit.value, sampleRate: fields.sampleRate.value, sampleInterval: fields.sampleInterval.value, intervalUnit: fields.intervalUnit.value, origin: fields.origin.value, signals: cols.map((column, i) => ({ column, name: names[i] || '', unit: units[i] || '', scale: numeric(scales, i, 1), offset: numeric(offsets, i, 0) })) };
  }
  return { form, fields, config };
}
