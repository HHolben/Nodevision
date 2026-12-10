// Nodevision/ApplicationSystem/public/ToolbarCallbacks/edit/wavRecordSignal.mjs
// This callback opens the active WAV editor's recording controls through the existing contextual toolbar without starting acquisition.
import { activeWavRecording } from '/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingRegistry.mjs';
export default function wavRecordSignal() {
  const recording = activeWavRecording();
  if (recording) recording.openToolbar();
}
