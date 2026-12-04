// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingHistory.mjs
// This module retains one recording transaction for bounded undo and redo without exposing its private waveform snapshots.

import { applyRecording } from './RecordingEdit.mjs';

function copy(doc) { return { sampleRate: doc.sampleRate, channels: doc.channels.map(channel => channel.slice()) }; }

// One shared snapshot history supports both waveform and encoded-document owners.
export function createRecordingSnapshotHistory(initial) {
  let current = { value: initial, revision: 0 }, previous = null, future = null, next = 1, saved = 0;
  return Object.freeze({
    get value() { return current.value; }, get revision() { return current.revision; }, get savedRevision() { return saved; },
    get dirty() { return current.revision !== saved; },
    commit(value) { previous = current; current = { value, revision: next++ }; future = null; },
    undo() { if (!previous) return false; future = current; current = previous; previous = null; return true; },
    redo() { if (!future) return false; previous = current; current = future; future = null; return true; },
    markSaved(revision = current.revision) { saved = revision; },
    dispose() { current = previous = future = null; }
  });
}

export function createRecordingHistory(document) {
  const history = createRecordingSnapshotHistory(copy(document));
  return Object.freeze({
    snapshot() { return copy(history.value); },
    commit(recording, options) {
      const edited = applyRecording(history.value, recording, options);
      history.commit({ sampleRate: edited.sampleRate, channels: edited.channels });
      return { startFrame: edited.startFrame, endFrame: edited.endFrame };
    },
    undo: history.undo, redo: history.redo, dispose: history.dispose
  });
}
