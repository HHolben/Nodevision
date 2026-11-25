// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCommands.mjs
// This module applies note insertion, deletion, duration, and clef commands for one MIDI editor. It uses the canonical document and history transactions while delegating viewport, score, and toolbar updates to the owning editor.
import { cursorInsertion, resolveInsertionBoundary } from './MidiInsertionCursor.mjs';

const DURATION_VALUES = new Set(["w", "h", "q", "8"]);

// Keep mutable document and selection state owned by the editor instance.
export function createMidiEditorCommands(context, actions) {
  const {
    selection, viewportAnchor, noteIsVisible, durationTicks,
    selectionSnapshot, cursorSnapshotAt, reportMidiEditError, updateStructureView,
    restoreSelection, refreshNoteHighlights, scrollNoteIntoView, syncMidiDirty,
    syncMIDIToolbarState, getSelectedIndices, stopPlayback, incrementalBatchIsPractical,
    rebuildScoreView, renderSheetMusic, restoreViewportAnchor, updateDurationSystems,
  } = actions;
  function insertNote(midi = null, duration = "q") {
    const baseMidi = selection.state.index >= 0 && context.currentNotesData[selection.state.index] && !context.currentNotesData[selection.state.index].rest
      ? context.currentNotesData[selection.state.index].midi
      : context.insertionPitch;
    const nextMidi = midi !== null && Number.isFinite(Number(midi)) ? Number(midi) : baseMidi;
    const nextDuration = DURATION_VALUES.has(duration) ? duration : "q";

    const anchor = viewportAnchor();
    const followEdit = noteIsVisible(selection.state.index);
    let note;
    try {
      const chosen = selection.state.index >= 0 ? {reference: context.currentNotesData[selection.state.index].note, location:null} : cursorInsertion(context.midiDocument, context.insertionCursor);
      note = context.midiHistory.insert(chosen.reference, Math.round(nextMidi), durationTicks(nextDuration), selectionSnapshot(), chosen.location,
        note => ({ ids:[], primary:null, anchor:null, cursor:cursorSnapshotAt(context.midiDocument.noteOrder.rank(note)+1) }));
    }
    catch (err) { reportMidiEditError(err); return; }
    const rank = context.midiDocument.noteOrder.rank(note);
    updateStructureView(rank, 0, [note], anchor);
    if (context.statusDiv) context.statusDiv.textContent = "Note inserted.";
    context.insertionPitch = nextMidi;
    restoreSelection({ ids: [], primary: null, anchor: null, cursor:cursorSnapshotAt(rank+1) });
    refreshNoteHighlights();
    if (followEdit) scrollNoteIntoView(selection.state.index);
    syncMidiDirty();
    syncMIDIToolbarState();
  }

  function backspaceNote() {
    if (selection.state.ids.size || !context.midiDocument) return false;
    const position = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!position?.left || position.track !== context.scoreTrack) return false;
    deleteSelectedNotes([position.rank - 1], true);
    return true;
  }

  function insertRest() {
    reportMidiEditError(new Error("Rest insertion is unavailable because it would move existing MIDI events."));
  }

  function deleteSelectedNotes(indices = getSelectedIndices(), backspace = false) {
    if (!indices.length) return;

    if (context.playbackState.status !== "stopped") {
      stopPlayback({ resetIndex: false, rerender: false });
    }

    const anchor = viewportAnchor();
    const followEdit = indices.some(index => noteIsVisible(index));
    const beforeSelection = selectionSnapshot();
    const deletedIds = new Set(indices.map(index => context.currentNotesData[index].note.id));
    const firstDeleted = indices[0];
    const channel = context.currentNotesData[firstDeleted].note.on.data[0] & 15;
    const left = context.currentNotesData[firstDeleted - 1]?.note;
    const right = context.currentNotesData.find((entry, index) => index >= firstDeleted && !deletedIds.has(entry.note.id))?.note;
    const afterCursor = { track:context.midiDocument.tracks.indexOf(context.scoreTrack), leftId:left?.id ?? null, rightId:right?.id ?? null, tick:backspace ? (left?.off.tick ?? right?.on.tick ?? 0) : context.currentNotesData[firstDeleted].note.on.tick, channel };
    const afterSelection = { ids:[], primary:null, anchor:null, cursor:afterCursor };
    try { context.midiHistory.edit(indices.map(index => ({ note: context.currentNotesData[index].note, delete: true })), beforeSelection, afterSelection); }
    catch (err) { reportMidiEditError(err); return; }
    const runs = [];
    for (const index of indices) {
      const last = runs.at(-1);
      if (last && last.at + last.removed === index) last.removed += 1;
      else runs.push({ at: index, removed: 1 });
    }
    if (context.midiDocument.noteOrder.count(context.scoreTrack) > 0 && incrementalBatchIsPractical(runs)) {
      runs.reverse();
      runs.forEach((run, i) => updateStructureView(run.at, run.removed, [], i === runs.length - 1 ? anchor : null, { deferRender: i !== runs.length - 1 }));
      restoreSelection(afterSelection); refreshNoteHighlights();
    } else {
      restoreSelection(afterSelection); rebuildScoreView(); renderSheetMusic(); restoreViewportAnchor(anchor);
    }
    if (followEdit && selection.state.index >= 0) scrollNoteIntoView(selection.state.index);
    syncMidiDirty();
    syncMIDIToolbarState();
    if (context.statusDiv) {
      const count = indices.length;
      context.statusDiv.textContent = backspace ? "Deleted note before cursor." : "Deleted " + (count > 1 ? count + " notes" : "selected note") + ".";
    }
    return true;
  }

  function setSelectedDuration(duration) {
    if (!DURATION_VALUES.has(duration)) return;
    const indices = getSelectedIndices();
    if (!indices.length) return;
    try {
      const changed = context.midiHistory.edit(indices.map(index => ({ note: context.currentNotesData[index].note, duration: durationTicks(duration) })), selectionSnapshot());
      if (!changed) return;
    } catch (err) { reportMidiEditError(err); return; }
    for (const index of indices) {
      const existing = context.currentNotesData[index];
      if (existing) existing.duration = duration;
    }
    updateDurationSystems(indices);
    syncMidiDirty();
    syncMIDIToolbarState();
  }

  function setClef(nextClef) {
    const allowed = new Set(["treble", "bass", "alto", "tenor"]);
    if (!allowed.has(nextClef)) return;
    context.currentClef = nextClef;
    renderSheetMusic();
    syncMIDIToolbarState();
  }

  return { insertNote, backspaceNote, insertRest, deleteSelectedNotes, setSelectedDuration, setClef };
}
