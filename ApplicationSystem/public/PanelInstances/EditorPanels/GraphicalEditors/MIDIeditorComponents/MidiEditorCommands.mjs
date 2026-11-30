// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCommands.mjs
// This module applies note insertion, deletion, duration, and clef commands for one MIDI editor. It uses the canonical document and history transactions while delegating viewport, score, and toolbar updates to the owning editor.
import { resolvedClef } from './MidiClefs.mjs';
import { cursorInsertion, resolveInsertionBoundary, onsetGroup } from './MidiInsertionCursor.mjs';

const DURATION_VALUES = new Set(["wd", "w", "hd", "h", "qd", "q", "8d", "8", "16d", "16"]);

// Keep mutable document and selection state owned by the editor instance.
export function createMidiEditorCommands(context, actions) {
  const {
    selection, viewportAnchor, noteIsVisible, durationTicks,
    selectionSnapshot, cursorSnapshotAt, reportMidiEditError, updateStructureView,
    restoreSelection, refreshNoteHighlights, scrollNoteIntoView, syncMidiDirty,
    syncMIDIToolbarState, getSelectedIndices, stopPlayback, incrementalBatchIsPractical,
    rebuildScoreView, renderSheetMusic, restoreViewportAnchor, updateDurationSystems, scrollCaretIntoView,
  } = actions;
  function insertNote(midi = null, duration = "q") {
    if (!context.trackVisibility.isVisible(context.scoreTrack)) { reportMidiEditError(new Error('Show a track before inserting notes.')); return; }
    context.keyboardSelection = null;
    context.entryDuration = DURATION_VALUES.has(duration) ? duration : "q";
    const baseMidi = selection.state.index >= 0 && context.currentNotesData[selection.state.index] && !context.currentNotesData[selection.state.index].rest
      ? context.currentNotesData[selection.state.index].midi
      : context.insertionPitch;
    const nextMidi = midi !== null && Number.isFinite(Number(midi)) ? Number(midi) : baseMidi;
    const nextDuration = DURATION_VALUES.has(duration) ? duration : "q";

    const anchor = viewportAnchor();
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
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:nextDuration }));
    restoreSelection({ ids: [], primary: null, anchor: null, cursor:cursorSnapshotAt(rank+1) });
    refreshNoteHighlights();
    scrollNoteIntoView(rank, { behavior: 'auto' });
    scrollCaretIntoView?.();
    syncMidiDirty();
    syncMIDIToolbarState();
  }

  function deleteCrossTrackSelection() {
    const notes = [...selection.state.ids].map(id => context.midiDocument.noteOrder.byId(id)).filter(Boolean);
    if (!notes.some(note => note.track !== context.scoreTrack)) return null;
    if (notes.some(note => !context.trackVisibility.isVisible(note.track))) { reportMidiEditError(Error('Show selected tracks before deleting their notes.')); return false; }
    const before = selectionSnapshot(), after = { ids: [], primary: null, anchor: null, cursor: before.cursor };
    try {
      if (context.playbackState.status !== 'stopped') stopPlayback({ resetIndex:false, rerender:false });
      context.midiHistory.edit(notes.map(note => ({ note, delete:true })), before, after, { mode:context.combinedLyricMode, activeVerse:context.midiVerseActions?.activeVerse });
      rebuildScoreView(); restoreSelection(after); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState();
      if (context.statusDiv) context.statusDiv.textContent = `Deleted ${notes.length} selected notes across tracks.`;
      return true;
    } catch (error) { reportMidiEditError(error); return false; }
  }
  function deleteAtCursor(backward = false) {
    if (!context.trackVisibility.isVisible(context.scoreTrack) || !context.midiDocument) return false;
    const crossTrack = deleteCrossTrackSelection();
    if (crossTrack !== null) return crossTrack;
    const selected = getSelectedIndices();
    if (selected.length) return Boolean(deleteSelectedNotes(selected, backward));
    const position = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!position || position.track !== context.scoreTrack) return false;
    const group = onsetGroup(context.midiDocument, context.scoreTrack, backward ? position.rank - 1 : position.rank);
    if (!group) return false;
    return Boolean(deleteSelectedNotes(Array.from({ length: group.end - group.start }, (_, i) => group.start + i), backward));
  }
  function backspaceNote() { return deleteAtCursor(true); }

  function insertRest() {
    if (!context.trackVisibility.isVisible(context.scoreTrack) || !context.insertionCursor) return;
    try {
      const tick = context.insertionCursor.tick + durationTicks(context.entryDuration || 'q');
      if (context.midiDocument.notes.some(note => note.track === context.scoreTrack && !note.on.deleted && !note.off.deleted && note.on.tick < tick && note.off.tick > context.insertionCursor.tick)) throw Error('A rest cannot be inserted over sounding notes.');
      const extendsTrack = tick > (context.scoreTrack.endEvent?.tick ?? 0);
      if (extendsTrack) { context.midiHistory.extendTrackEnd(context.scoreTrack, tick, selectionSnapshot()); syncMidiDirty(); }
      const rank = context.midiDocument.noteOrder.insertionRank({ track: context.scoreTrack, id: -1, on: { tick, order: -Infinity } });
      restoreSelection({ ids: [], primary: null, anchor: null, cursor: { ...cursorSnapshotAt(rank), tick } });
      if (extendsTrack) renderSheetMusic();
      refreshNoteHighlights(); scrollCaretIntoView?.(); syncMIDIToolbarState();
      if (context.statusDiv) context.statusDiv.textContent = 'Rest entered; caret advanced without moving notes.';
    } catch (error) { reportMidiEditError(error); }
  }

  function deleteSelectedNotes(indices = getSelectedIndices(), backspace = false) {
    if (!context.trackVisibility.isVisible(context.scoreTrack)) return;
    const crossTrack = deleteCrossTrackSelection(); if (crossTrack !== null) return crossTrack;
    if (!indices.length) return;
    context.keyboardSelection = null;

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
    const afterCursor = { track:context.midiDocument.tracks.indexOf(context.scoreTrack), leftId:left?.id ?? null, rightId:right?.id ?? null, tick:context.currentNotesData[firstDeleted].note.on.tick, channel };
    const afterSelection = { ids:[], primary:null, anchor:null, cursor:afterCursor };
    try { context.midiHistory.edit(indices.map(index => ({ note: context.currentNotesData[index].note, delete: true })), beforeSelection, afterSelection, { mode:context.combinedLyricMode, activeVerse:context.midiVerseActions?.activeVerse }); }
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
    if (!context.trackVisibility.isVisible(context.scoreTrack)) return;
    if (!DURATION_VALUES.has(duration)) return;
    const indices = getSelectedIndices();
    if (!indices.length) return;
    if ([...selection.state.ids].some(id => context.midiDocument.noteOrder.byId(id)?.track !== context.scoreTrack)) { reportMidiEditError(Error('Changing duration across tracks is not available yet.')); return; }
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

  function setClef(nextClef, track = context.scoreTrack) {
    try {
      if (!context.midiHistory?.setClef(track, nextClef, selectionSnapshot())) return;
      if (track === context.scoreTrack || context.multitrackLayout) { context.currentClef = resolvedClef(context.scoreTrack); renderSheetMusic(); }
      context.midiLayers?.refresh(); syncMidiDirty();
    } catch (error) { reportMidiEditError(error); }
  }

  return { insertNote, backspaceNote, deleteAtCursor, insertRest, deleteSelectedNotes, setSelectedDuration, setClef };
}
