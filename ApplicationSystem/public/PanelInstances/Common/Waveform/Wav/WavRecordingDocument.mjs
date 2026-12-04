// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs
// This module owns one editable PCM16 WAV document, recording revisions, undo history, and save snapshots independently of waveform display.

import { createRecordingSnapshotHistory } from './RecordingHistory.mjs';
import { inspectPcm16RecordingFile, writePcm16Recording } from './Pcm16RecordingWriter.mjs';

export function createWavRecordingDocument({ id, bytes, diskRevision }) {
  if (typeof id !== 'string' || !id || !(bytes instanceof ArrayBuffer) || typeof diskRevision !== 'string' || !diskRevision) throw new TypeError('Invalid WAV document identity or revision');
  inspectPcm16RecordingFile(bytes);
  const history = createRecordingSnapshotHistory(bytes.slice(0));
  let disposed = false, revisionOnDisk = diskRevision, saving = false, caret = 0;
  const active = () => { if (disposed) throw new Error('WAV document is disposed'); };
  return Object.freeze({
    get id() { return id; }, get revision() { active(); return history.revision; }, get savedRevision() { active(); return history.savedRevision; },
    get isDirty() { return !disposed && (history.dirty || saving); }, get isSaving() { return saving; },
    get byteLength() { active(); return history.value.byteLength; },
    get format() { active(); const f = inspectPcm16RecordingFile(history.value); return { sampleRate: f.rate, channels: f.channels, frames: f.frames }; },
    get caret() { active(); return caret; },
    setCaret(frame) { active(); if (!Number.isSafeInteger(frame) || frame < 0 || frame > inspectPcm16RecordingFile(history.value).frames) throw new RangeError('Invalid recording caret'); caret = frame; },
    snapshot() { active(); return history.value.slice(0); },
    commit(recording, options) {
      active(); const edit = writePcm16Recording(history.value, recording, { ...options, startFrame: options?.startFrame ?? caret });
      history.commit(edit.bytes); caret = edit.endFrame; return { startFrame: edit.startFrame, endFrame: edit.endFrame };
    },
    undo() { active(); const changed = history.undo(); if (changed) caret = Math.min(caret, inspectPcm16RecordingFile(history.value).frames); return changed; },
    redo() { active(); const changed = history.redo(); if (changed) caret = Math.min(caret, inspectPcm16RecordingFile(history.value).frames); return changed; },
    async save(writer) {
      active(); if (saving) throw new Error('A WAV save is already in progress');
      if (typeof writer !== 'function') throw new TypeError('Revision-aware save function required');
      const bytes = history.value.slice(0), revision = history.revision, expected = revisionOnDisk;
      saving = true;
      try {
        const result = await writer({ id, bytes, expected });
        if (!result || typeof result.diskRevision !== 'string' || !result.diskRevision) throw new Error('WAV save did not return a revision');
        if (!disposed) { revisionOnDisk = result.diskRevision; history.markSaved(revision); }
        return !disposed && !history.dirty;
      } finally { saving = false; }
    },
    dispose() { if (disposed) return; disposed = true; history.dispose(); }
  });
}
