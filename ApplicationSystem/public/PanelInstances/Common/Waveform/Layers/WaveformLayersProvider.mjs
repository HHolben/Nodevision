// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformLayersProvider.mjs
// This module presents an editor-owned waveform layer collection through Nodevision's shared Layers panel and delegates changes to the collection.
import { createAssignmentControls } from './WaveformAssignmentControls.mjs';
import { createTransformControls } from './WaveformTransformControls.mjs';
import { renderFlatLayerPanel } from '../../Layers/LayerPanelSurface.mjs';
import { renderWaveformRecordingInputs } from './WaveformRecordingInputs.mjs';
import { promptWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
export function createWaveformLayersProvider(layers, recordingSelection = null) {
  const hosts = new Set();
  function render(host) {
    renderFlatLayerPanel({ panelEl: host, layers: layers.list(), titleText: 'Waveform layers', activeLayerId: layers.selected(), reverse: false,
      getLayerName: layer => layer.name, onSelectLayer: layer => layers.select(layer.id), onToggleVisible: layer => layers.visibility(layer.id, !layer.visible),
      onMoveLayerUp: layer => layers.move(layer.id, -1), onMoveLayerDown: layer => layers.move(layer.id, 1),
      onRenameLayer: async layer => { const previousName = layer.name; const name = await promptWorkspace('Rename layer:', previousName, { title: 'Rename layer' }); if (name?.trim() && hosts.has(host) && layers.list().some(current => current.id === layer.id && current.name === previousName)) layers.rename(layer.id, name); },
      onDeleteLayer: layer => layers.remove(layer.id), onAddLayer: () => { const id = layers.selected(); if (id) layers.duplicate(id); }, addDisabled: !layers.selected(), addTitle: 'Duplicate selected layer',
      renderLayerDetails(wrapper, layer) {
        const info = document.createElement('div'), channel = layers.resolve(layer.source); info.textContent = `Source: ${layers.document.title || layers.document.id} — ${channel.name}`;
        const color = document.createElement('input'); color.type = 'color'; color.value = layer.color; color.setAttribute('aria-label', `Color for ${layer.name}`); color.onchange = () => layers.color(layer.id, color.value);
        wrapper.append(info, color);
        if (layer.id === layers.selected()) wrapper.append(createAssignmentControls(layers, layer), createTransformControls(layers, layer, channel));
      },
    });
    const notice = document.createElement('p'); notice.textContent = layers.document?.provenance?.sourceFormat === 'CSV' ? 'Layers and assignments are temporary. Output assignments do not activate audio.' : 'Layers and assignments are temporary. Output assignments do not play audio; playback uses the original WAV file.'; host.append(notice);
    if (recordingSelection) renderWaveformRecordingInputs(host, recordingSelection);
  }
  const unsubscribe = layers.subscribe(() => { for (const host of hosts) render(host); });
  const unsubscribeRecording = recordingSelection?.subscribe(() => { for (const host of hosts) render(host); });
  return { id: 'waveform', title: 'Layers — Waveform', attachHost(host) { hosts.add(host); render(host); return () => { hosts.delete(host); host.replaceChildren(); }; }, dispose() { unsubscribe(); unsubscribeRecording?.(); hosts.clear(); } };
}
