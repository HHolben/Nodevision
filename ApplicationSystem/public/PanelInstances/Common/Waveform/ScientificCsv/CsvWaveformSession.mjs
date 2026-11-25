// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/CsvWaveformSession.mjs
// This module coordinates explicit scientific CSV import preview and cancellation in the existing spreadsheet editor without writing the source file.
import { importWaveformCsv } from './ImportCsv.mjs';
import { createCsvImportControls } from './CsvImportControls.mjs';
import { mountCsvWaveform } from './CsvWaveformView.mjs';
export function createCsvWaveformSession({ host, table, text, filePath }) {
  const root = document.createElement('section'); root.dataset.csvWaveformSession = ''; root.style.cssText = 'overflow:auto;flex:1;min-height:0'; host.append(root);
  const { form, config } = createCsvImportControls(root, text, filePath), status = document.createElement('p'); status.setAttribute('role', 'status'); form.append(status);
  const analyze = document.createElement('button'), open = document.createElement('button'), close = document.createElement('button');
  analyze.textContent = 'Analyze waveform'; open.textContent = 'Open waveform'; close.textContent = 'Cancel / close waveform'; open.disabled = true;
  analyze.type = open.type = close.type = 'button'; analyze.dataset.csvWaveformAction = 'analyze'; open.dataset.csvWaveformAction = 'open'; close.dataset.csvWaveformAction = 'close'; form.append(analyze, open, close);
  let candidate = null, disposeView = null, disposed = false;
  form.addEventListener('input', () => { candidate = null; open.disabled = true; });
  analyze.onclick = () => { try { candidate = importWaveformCsv(text, config()); const c = candidate.channels[0]; status.textContent = `${c.count} samples, ${candidate.channels.length} channels; interval ${c.timing.interval} s, rate ${c.timing.rate} Hz; timing ${candidate.metadata.timingMode} validated (tolerance ${candidate.metadata.timingToleranceSeconds} s). Channels: ${candidate.channels.map(channel => `${channel.name} [${channel.calibration.unit || 'dimensionless'}]`).join(', ')}. Units and columns are user-selected.`; open.disabled = false; } catch (error) { candidate = null; open.disabled = true; status.textContent = `Import failed: ${error.message}`; } };
  open.onclick = () => { if (!candidate || disposed) return; disposeView?.(); table.hidden = true; disposeView = mountCsvWaveform(root, candidate, filePath); status.textContent = 'Waveform open. The source CSV and spreadsheet remain unchanged.'; };
  function dispose() { if (disposed) return; disposed = true; disposeView?.(); table.hidden = false; root.remove(); }
  close.onclick = dispose; return dispose;
}
