// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorDocument.mjs
// This module initializes one editor's canonical MIDI document, history, notation view, and dirty state. It preserves exact tick-division validation and delegates selection and toolbar publication to the owning instance.
import { measureMidiActivation } from '/panels/midiActivationProfile.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { insertionBoundary } from './MidiInsertionCursor.mjs';

// Keep profiling and canonical document ownership scoped to the editor instance.
export function createMidiEditorDocument(state, { isActive, updateSelectionType }) {
  function syncMidiDirty() {
    state.midiIsDirty = Boolean(state.midiHistory?.dirty);
    if (isActive() && window.NodevisionState?.fileIsDirty !== state.midiIsDirty) updateToolbarState({ fileIsDirty: state.midiIsDirty }, { rebuildDropdowns: false });
  }

  function scoreProfileStart() { return Array.isArray(window.__midiScoreProfile) ? performance.now() : null; }
  function scoreProfileEnd(stage, start, detail) { if (start !== null) window.__midiScoreProfile?.push({ stage, ms: performance.now() - start, ...detail }); }
  function notationDuration(note) {
    const division = state.midiDocument.division & 0x8000 ? null : state.midiDocument.division;
    const values = [["w", 4], ["h", 2], ["q", 1], ["8", 0.5]];
    const beats = division ? (note.off.tick - note.on.tick) / division : 1;
    return values.reduce((best, candidate) => Math.abs(candidate[1] - beats) < Math.abs(best[1] - beats) ? candidate : best)[0];
  }
  function rebuildScoreView() {
    const profileStart = scoreProfileStart();
    const track = state.midiDocument.tracks.includes(state.scoreTrack) ? state.scoreTrack : state.midiDocument.tracks.find(t => state.midiDocument.noteOrder.count(t) > 0) || state.midiDocument.tracks[0];
    state.scoreTrack = track || null;
    state.currentNotesData = state.midiDocument.noteOrder.range(track, 0, state.midiDocument.noteOrder.count(track)).map(note => ({
      midi: note.on.data[1], duration: notationDuration(note), rest: false, note,
    }));
    state.scoreLayout = null;
    updateSelectionType();
    scoreProfileEnd("scoreView", profileStart);
  }
  function extractNotesForEditor(buffer) {
    const parseStart = scoreProfileStart();
    state.midiDocument = measureMidiActivation("midi:parseAndIndexes", () => parseMidiDocument(buffer));
    scoreProfileEnd("parseAndIndexes", parseStart);
    state.midiHistory = createMidiHistory(state.midiDocument);
    rebuildScoreView();
    state.insertionCursor = insertionBoundary(state.midiDocument, state.scoreTrack, 0);
    return state.currentNotesData;
  }

  function durationTicks(duration) {
    if (!state.midiDocument || state.midiDocument.division & 0x8000) throw new Error("Duration editing is unavailable for SMPTE time division.");
    const ticks = state.midiDocument.division * ({ w: 4, h: 2, q: 1, "8": 0.5 }[duration] || 1);
    if (!Number.isInteger(ticks)) throw new Error("This duration cannot be represented exactly in this file's tick division.");
    return ticks;
  }
  function reportMidiEditError(error) {
    if (state.statusDiv) state.statusDiv.textContent = error.message || String(error);
  }

  return { syncMidiDirty, scoreProfileStart, scoreProfileEnd, notationDuration, rebuildScoreView,
    extractNotesForEditor, durationTicks, reportMidiEditError };
}
