// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorSave.mjs
// This module serializes and saves the owning MIDI editor's canonical document. It marks only the saved history revision clean and preserves concurrent edits, failure handling, and saved-file notifications.
import { serializeMidiDocument } from './MidiDocument.mjs';
import { notifyFileSaved } from '/ToolbarCallbacks/file/saveFile/utils.mjs';

// Capture document and revision before awaiting the server so later edits remain dirty.
export function createMidiEditorSave({ getDocument, getHistory, getFilePath, syncMidiDirty }) {
  const getEditorMIDI = () => {
    if (!getDocument()) throw new Error("No MIDI document is loaded.");
    return serializeMidiDocument(getDocument());
  };

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
    let binary = "";
    const chunkSize = 0x1000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary);
  }

  const saveMIDIFile = async (path, { notify = true } = {}) => {
    const targetPath = path || getFilePath() || window.currentActiveFilePath || window.selectedFilePath;
    if (!targetPath) throw new Error("Failed to save MIDI file: no target path.");

    const savingDocument = getDocument();
    const savingHistory = getHistory();
    const savingRevision = savingHistory?.revision;
    const midiContent = getEditorMIDI();
    if (!(midiContent instanceof ArrayBuffer)) {
      throw new Error("Failed to save MIDI file: editor content is missing.");
    }

    const base64 = arrayBufferToBase64(midiContent);
    const res = await fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: targetPath,
        content: base64,
        encoding: "base64",
        mimeType: "audio/midi",
      }),
    });

    const text = await res.text().catch(() => "");
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = text;
    }
    if (!res.ok || !payload?.success) {
      const msg = payload?.error || (typeof payload === "string" && payload.trim() ? payload : null) || `Save failed (${res.status})`;
      throw new Error(msg);
    }
    console.log("Saved MIDI file:", targetPath);
    savingHistory?.markSaved(savingRevision);
    if (getDocument() === savingDocument && getHistory() === savingHistory) syncMidiDirty();
    if (notify) notifyFileSaved(targetPath);
  };

  return { getEditorMIDI, saveMIDIFile };
}
