// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingHistory.mjs
// This module retains one recording transaction for bounded undo and redo without exposing its private waveform snapshots.

import { applyRecording } from './RecordingEdit.mjs';

function copy(doc) { return { sampleRate: doc.sampleRate, channels: doc.channels.map(channel => channel.slice()) }; }

export function createRecordingHistory(document) {
  let current = copy(document), previous = null, future = null;
  return Object.freeze({
    snapshot() { return copy(current); },
    commit(recording, options) {
      const edited = applyRecording(current, recording, options);
      previous = current;
      current = { sampleRate: edited.sampleRate, channels: edited.channels };
      future = null;
      return { startFrame: edited.startFrame, endFrame: edited.endFrame };
    },
    undo() { if (!previous) return false; future = current; current = previous; previous = null; return true; },
    redo() { if (!future) return false; previous = current; current = future; future = null; return true; },
    dispose() { current = previous = future = null; }
  });
}
