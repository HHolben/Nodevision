// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorSave.mjs
// This module serializes and saves the owning MIDI editor's canonical document. It marks only the saved history revision clean and preserves concurrent edits, failure handling, and saved-file notifications.
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { notifyFileSaved } from '/ToolbarCallbacks/file/saveFile/utils.mjs';
import { documentRevision, saveDocumentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';

// Capture document and revision before awaiting the server so later edits remain dirty.
export function createMidiEditorSave({ getDocument, getHistory, getFilePath, syncMidiDirty, getDiskRevision, setDiskRevision, getReloadElement, prepareSave }) {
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
    if (prepareSave && !prepareSave()) throw new Error('Finish the current lyric edit before saving.');
    const targetPath = path || getFilePath() || window.currentActiveFilePath || window.selectedFilePath;
    if (!targetPath) throw new Error("Failed to save MIDI file: no target path.");

    const savingDocument = getDocument();
    const savingHistory = getHistory();
    const savingRevision = savingHistory?.revision;
    const midiContent = getEditorMIDI();
    if (!(midiContent instanceof ArrayBuffer)) {
      throw new Error("Failed to save MIDI file: editor content is missing.");
    }
    // Reject malformed output before making a request that could replace the file.
    parseMidiDocument(midiContent);

    const base64 = arrayBufferToBase64(midiContent);
    const nextDiskRevision = await documentRevision(midiContent);
    const saveResult = await saveDocumentRevision({
        path: targetPath,
        content: base64,
        encoding: "base64",
        mimeType: "audio/midi",
      }, sameDocumentPath(targetPath, getFilePath()) ? getDiskRevision() : null, { onReload: createGraphicalReload(getFilePath(), getReloadElement) });
    if (saveResult.reloaded) return false;
    if (saveResult.savedCopy) { if (notify) notifyFileSaved(saveResult.savedCopy); return false; }
    const savedOriginal = sameDocumentPath(targetPath, getFilePath());
    if (getDocument() === savingDocument && savedOriginal) setDiskRevision(nextDiskRevision);
    console.log("Saved MIDI file:", targetPath);
    if (savedOriginal) savingHistory?.markSaved(savingRevision);
    if (savedOriginal && getDocument() === savingDocument && getHistory() === savingHistory) syncMidiDirty();
    if (notify) notifyFileSaved(targetPath);
    // A later edit is still unsaved; callers such as the switch guard must not
    // treat this snapshot as permission to discard it.
    if (savedOriginal && getDocument() === savingDocument && getHistory() === savingHistory && savingHistory?.dirty) return false;
  };

  return { getEditorMIDI, saveMIDIFile };
}
