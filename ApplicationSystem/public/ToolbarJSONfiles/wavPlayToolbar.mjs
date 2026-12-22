import { activeWavRecording } from '/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs';

export function initToolbarWidget(host) {
  host.classList.add('nv-wav-play-toolbar');
  let current, detach;
  const refresh = () => {
    const editor = activeWavRecording();
    if (editor === current) return;
    detach?.(); detach = null; current = editor; host.replaceChildren();
    if (editor) detach = editor.mountPlaybackToolbar(host);
    else host.textContent = 'Select an active WAV editor to play.';
  };
  window.addEventListener('activePanelChanged', refresh);
  host.__nvCleanupWavPlayWidget = () => { window.removeEventListener('activePanelChanged', refresh); detach?.(); };
  refresh();
}
