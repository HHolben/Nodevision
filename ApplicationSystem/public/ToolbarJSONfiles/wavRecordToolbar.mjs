// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/wavRecordToolbar.mjs
// This widget mounts the active WAV editor's existing recording controls into the shared contextual sub-toolbar and restores them on cleanup.
import { activeWavRecording } from '/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs';
export function initToolbarWidget(host) {
  host.classList.add('nv-wav-record-toolbar');
  let current, detach;
  const refresh = () => {
    const recording = activeWavRecording();
    if (recording === current) return;
    detach?.(); detach = null; current = recording; host.replaceChildren();
    if (recording) detach = recording.mountToolbar(host);
    else host.textContent = 'Select an active WAV editor to record.';
  };
  window.addEventListener('activePanelChanged', refresh);
  host.__nvCleanupWavRecordWidget = () => { window.removeEventListener('activePanelChanged', refresh); detach?.(); };
  refresh();
}
