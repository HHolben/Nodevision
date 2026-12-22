import { activeWavRecording } from '/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs';

export default function wavPlaySignal() {
  activeWavRecording()?.openPlaybackToolbar();
}
