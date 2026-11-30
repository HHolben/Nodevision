// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorDocument.mjs
// This module initializes one editor's canonical MIDI document, history, notation view, and dirty state. It preserves exact tick-division validation and delegates selection and toolbar publication to the owning instance.
import { interpretDuration, RHYTHMS } from './MidiRhythm.mjs';
import { measureMidiActivation } from '/panels/midiActivationProfile.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { resolvedClef } from './MidiClefs.mjs';
import { insertionBoundary } from './MidiInsertionCursor.mjs';
import { assertMidiScoreCompatibility } from './MidiEditorCompatibility.mjs';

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
    return division ? interpretDuration(note.off.tick - note.on.tick, division) : 'q';
  }
  function rebuildScoreView() {
    const profileStart = scoreProfileStart();
    const tracks = state.midiDocument.tracks, visible = tracks.filter(t => state.trackVisibility.isVisible(t));
    const musical = t => state.midiDocument.noteOrder.count(t) > 0 || t.events.some(event => !event.deleted && event.data[0] >= 0x80 && event.data[0] < 0xf0);
    const track = visible.includes(state.scoreTrack) ? state.scoreTrack : visible.find(t => state.midiDocument.noteOrder.count(t) > 0) || visible.find(musical) || tracks.find(musical) || visible[0] || tracks[0];
    state.scoreTrack = track || null;
    state.currentClef = resolvedClef(track);
    state.currentNotesData = state.midiDocument.noteOrder.range(track, 0, state.midiDocument.noteOrder.count(track)).map(note => ({
      midi: note.on.data[1], duration: notationDuration(note), rest: false, note,
    }));
    state.scoreLayout = null;
    updateSelectionType();
    scoreProfileEnd("scoreView", profileStart);
  }
  function extractNotesForEditor(buffer) {
    const parseStart = scoreProfileStart();
    const document = measureMidiActivation("midi:parseAndIndexes", () => parseMidiDocument(buffer));
    assertMidiScoreCompatibility(document);
    state.midiDocument = document;
    scoreProfileEnd("parseAndIndexes", parseStart);
    state.midiHistory = createMidiHistory(state.midiDocument);
    rebuildScoreView();
    state.insertionCursor = insertionBoundary(state.midiDocument, state.scoreTrack, 0);
    return state.currentNotesData;
  }

  function durationTicks(duration) {
    if (!state.midiDocument || state.midiDocument.division & 0x8000) throw new Error("Duration editing is unavailable for SMPTE time division.");
    const ticks = state.midiDocument.division * (RHYTHMS.find(([name]) => name === duration)?.[1] ?? 1);
    if (!Number.isInteger(ticks)) throw new Error("This duration cannot be represented exactly in this file's tick division.");
    return ticks;
  }
  function reportMidiEditError(error) {
    if (state.statusDiv) state.statusDiv.textContent = error.message || String(error);
  }

  return { syncMidiDirty, scoreProfileStart, scoreProfileEnd, notationDuration, rebuildScoreView,
    extractNotesForEditor, durationTicks, reportMidiEditError };
}
