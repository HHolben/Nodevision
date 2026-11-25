// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformLayerRegistry.mjs
// This module registers independent waveform editor providers and resolves the provider belonging to the active graphical editor without owning their layer data.
const entries = new Set();
const normalize = value => String(value || '').replace(/[?#].*$/, '').replace(/^\/?Notebook\//i, '').replace(/^\/+/, '');
export function activeWaveformProvider() {
  const state = window.NodevisionState || {};
  if (!['SoundFamilyEditing', 'GraphicalEditing', 'CSVediting'].includes(state.currentMode)) return null;
  const path = normalize(state.activeEditorFilePath || window.currentActiveFilePath);
  const candidates = [...entries].filter(e => e.host.isConnected && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(e.host)) && (!path || normalize(e.path) === path));
  return (candidates.find(e => e.host.closest('.panel-cell') === window.activeCell) || candidates.at(-1))?.provider || null;
}
export function registerWaveformProvider(host, path, provider) {
  const entry = { host, path, provider }; entries.add(entry); window.dispatchEvent(new Event('nv-waveform-layers-provider-changed'));
  return () => { entries.delete(entry); window.dispatchEvent(new Event('nv-waveform-layers-provider-changed')); };
}
