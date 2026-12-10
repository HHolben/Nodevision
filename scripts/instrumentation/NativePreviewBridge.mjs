// Adapt the shared bounded waveform renderer to a native window's line canvas.
import { createLiveRecordingPreview } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/LiveRecordingPreview.mjs';

export function createNativePreviewBridge(send) {
  let lines = [], previous;
  const context = {
    clearRect() { lines = []; }, beginPath() { lines = []; },
    moveTo(x, y) { previous = [x, y]; },
    lineTo(x, y) { if (previous) lines.push([...previous, x, y]); },
    stroke() {}
  };
  const canvas = { width: 400, height: 160, getContext: () => context };
  const info = { set textContent(value) { send({ event: 'preview', lines, text: value }); } };
  return createLiveRecordingPreview({}, { canvas, info });
}
