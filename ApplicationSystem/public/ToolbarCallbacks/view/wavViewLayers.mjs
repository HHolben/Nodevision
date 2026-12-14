// Nodevision/ApplicationSystem/public/ToolbarCallbacks/view/wavViewLayers.mjs
// This callback opens the existing Layers panel beside the active WAV editor while preserving the editor's active tab and recording context.
import { activeWavRecording } from '/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs';
import { ensureAdjacentPanelCell } from '/panels/workspaceParts/workspaceAdjacentPanel.mjs';
import { activatePanelTab } from '/panels/panelTabs.mjs';
import { alertWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
export default function wavViewLayers() {
  const recording = activeWavRecording(); if (!recording) return;
  const adjacent = ensureAdjacentPanelCell({ originCell: recording.editorCell(), panelId: 'SVGLayersPanel', panelClass: 'InfoPanel', activate: false });
  if (!adjacent?.cell || !window.__nvOpenPanelTab) { void alertWorkspace('Unable to open a companion Layers panel.'); return; }
  const tabs = adjacent.cell.__nvPanelTabs, existing = tabs?.tabs.find(tab => tab.panelType === 'SVGLayersPanel');
  if (existing) { if (tabs.activeTabId !== existing.tabId) activatePanelTab(adjacent.cell, existing.tabId, { announce: false }); return; }
  window.__nvOpenPanelTab(adjacent.cell, 'SVGLayersPanel', 'InfoPanel', { __nvPreserveActiveContext: true, preferredContext: 'waveform' });
}
