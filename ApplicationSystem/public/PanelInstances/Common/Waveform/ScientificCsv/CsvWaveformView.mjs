// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/ScientificCsv/CsvWaveformView.mjs
// This module mounts an imported scientific waveform in the shared viewport and Layers panel without creating audio playback or altering the source CSV.
import { createWaveformLayers } from '../Layers/WaveformLayers.mjs';
import { createWaveformLayersProvider } from '../Layers/WaveformLayersProvider.mjs';
import { registerWaveformProvider } from '../Layers/WaveformLayerRegistry.mjs';
import { createWaveformViewport } from '../Viewport/Viewport.mjs';
import { exportWaveformCsv } from './ExportCsv.mjs';
export function mountCsvWaveform(host, doc, filePath) {
  const layers = createWaveformLayers(doc), provider = createWaveformLayersProvider(layers);
  const unregister = registerWaveformProvider(host, filePath, provider);
  const panel = document.createElement('section'), status = document.createElement('p'), canvas = document.createElement('canvas'), selector = document.createElement('select');
  status.textContent = 'Scientific waveform — layer settings and output assignments are temporary. No audio output is active.';
  selector.setAttribute('aria-label', 'Waveform layer'); canvas.style.cssText = 'width:100%;display:block'; canvas.height = 300;
  panel.append(status, selector, canvas); host.append(panel);
  const viewport = createWaveformViewport({ canvas, host: panel, channel: doc.channels[0] });
  function refresh(fit = false) {
    const list = layers.list(); selector.replaceChildren();
    for (const layer of list) { const option = document.createElement('option'); option.value = layer.id; option.textContent = layer.name; selector.append(option); }
    selector.value = layers.selected() || ''; selector.hidden = list.length < 2;
    viewport.setTraces(list.map(layer => ({ ...layer, channel: layers.resolve(layer.source), selected: layer.id === layers.selected() })), { fit });
  }
  selector.onchange = () => layers.select(selector.value);
  const unsubscribe = layers.subscribe(event => { if (event.kind !== 'destination') refresh(); }); refresh(true);
  function addExport(label, mode) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.csvWaveformExport = mode;
    button.onclick = () => { try {
      const entries = mode === 'original' ? doc.channels.map(channel => ({ channel })) : layers.list().filter(layer => layer.visible).map(layer => ({ ...layer, channel: layers.resolve(layer.source) }));
      const text = exportWaveformCsv(entries, { mode }), url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `waveform-${mode}-export.csv`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = `Exported ${mode} values. Layer settings remain temporary.`;
    } catch (error) { status.textContent = `Export failed: ${error.message}`; } }; panel.append(button);
  }
  addExport('Export original calibrated CSV', 'original'); addExport('Export visible transformed CSV', 'effective');
  return () => { unsubscribe(); unregister(); provider.dispose(); viewport.dispose(); layers.dispose(); panel.remove(); };
}
