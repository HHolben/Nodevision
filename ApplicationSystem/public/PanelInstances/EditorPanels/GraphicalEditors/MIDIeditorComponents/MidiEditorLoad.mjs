// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorLoad.mjs
// This module loads and initializes a MIDI editor document with cancellation and stale-host checks. It delegates canonical parsing, panel construction, score rendering, and cleanup to the owning editor without sharing document state.
import { fetchMidiFile } from '/utils/midiFileLoading.mjs';
import { toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { documentRevision } from '/utils/documentRevision.mjs';

// Reject late responses before they can update a replaced or closed host.
export async function loadMidiEditorDocument(context, { normalizedPath, loadController, operation, generation, wrapper, container, cleanup }, actions) {
  const { extractNotesForEditor, initializePanels, renderSheetMusic, syncMIDIToolbarState } = actions;
  try {
    let sourceBytes;
    const buffer = await fetchMidiFile(toNotebookAssetUrl(normalizedPath), { signal: loadController.signal, operation, onSourceBytes: bytes => { sourceBytes = bytes; } });
    const diskRevision = await documentRevision(sourceBytes);
    if (generation !== context.midiRenderGeneration || context.midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return "stale"; }
    context.currentMidiBuffer = buffer;
    context.midiDiskRevision = diskRevision;
    try {
      operation?.record("parse-start");
      context.currentNotesData = extractNotesForEditor(context.currentMidiBuffer);
      initializePanels();
      operation?.record("parse-and-indexes");
      renderSheetMusic();
      operation?.record("score-mounted");
      syncMIDIToolbarState();
      context.statusDiv.textContent = context.rendererDiv.hidden ? 'No musical tracks are visible. Show or select a track in Layers to edit its score.' : context.currentNotesData.length
        ? "Click staff space for the green cursor; use Left/Right to move it and Backspace to delete before it. Select notes to Delete or drag their pitch."
        : "Empty score. Use Insert → Note or the MIDI keyboard to add the first note.";
    } catch (parseErr) {
      context.midiDocument = null;
      throw parseErr;
    }
  } catch (err) {
    if (generation !== context.midiRenderGeneration || context.midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return "stale"; }
    operation?.record("error", { message: err?.message || String(err) });
    const message = document.createElement("div");
    message.style.cssText = "color:red;padding:12px";
    message.textContent = `Failed to load MIDI file: ${err.message}`;
    wrapper.replaceChildren(message);
    console.error(err);
    return "error";
  }

  return "loaded";
}
