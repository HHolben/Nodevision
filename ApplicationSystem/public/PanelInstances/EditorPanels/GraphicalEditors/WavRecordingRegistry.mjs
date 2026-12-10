// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs
// This module resolves the WAV recording controls owned by the active graphical editor and unregisters them when their editor closes.
const entries = new Set();
let lastActive, ownerInvalidated = false;
const normalize = value => String(value || '').replace(/[?#].*$/, '').replace(/^\/?Notebook\//i, '').replace(/^\/+/, '');
export function activeWavRecording() {
  const state = window.NodevisionState || {};
  if (!['SoundFamilyEditing', 'GraphicalEditing'].includes(state.currentMode)) return null;
  const path = normalize(state.activeEditorFilePath || window.currentActiveFilePath);
  if (!/\.wav$/i.test(path)) return null;
  const candidates = [...entries].filter(e => e.host.isConnected && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(e.host)) && normalize(e.path) === path);
  const focused = candidates.find(e => e.host.closest('.panel-cell') === window.activeCell);
  if (focused) { lastActive = focused; ownerInvalidated = false; }
  const selected = focused || (candidates.includes(lastActive) ? lastActive : !ownerInvalidated && candidates.length === 1 ? candidates[0] : null);
  return selected?.api || null;
}
export function registerWavRecording(host, path, api) {
  const entry = { host, path, api }; entries.add(entry);
  return () => { entries.delete(entry); if (lastActive === entry) { lastActive = null; ownerInvalidated = true; } };
}
