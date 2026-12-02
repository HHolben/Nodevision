// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCommands.mjs
// This module applies note insertion, deletion, duration, and clef commands for one MIDI editor. It uses the canonical document and history transactions while delegating viewport, score, and toolbar updates to the owning editor.
import { resolvedClef } from './MidiClefs.mjs';
import { RHYTHMS } from './MidiRhythm.mjs';
import { cursorInsertion, resolveInsertionBoundary, onsetGroup } from './MidiInsertionCursor.mjs';
import { liveRests } from './MidiRests.mjs';
import { createMidiRestCommands } from './MidiRestCommands.mjs';
import { requiresSequentialInsert, prepareSequentialInsert } from './MidiSequentialInsert.mjs';
import { orderedMusicalEvents } from './MidiInferredRests.mjs';

const DURATION_VALUES = new Set(RHYTHMS.map(([name]) => name));

// Keep mutable document and selection state owned by the editor instance.
export function createMidiEditorCommands(context, actions) {
  const {
    selection, viewportAnchor, noteIsVisible, durationTicks,
    selectionSnapshot, cursorSnapshotAt, reportMidiEditError, updateStructureView,
    restoreSelection, refreshNoteHighlights, scrollNoteIntoView, syncMidiDirty,
    syncMIDIToolbarState, getSelectedIndices, stopPlayback, incrementalBatchIsPractical,
    rebuildScoreView, renderSheetMusic, restoreViewportAnchor, updateDurationSystems, scrollCaretIntoView,
  } = actions;
  const restCommands = createMidiRestCommands(context, actions);
  function insertNote(midi = null, duration = context.entryDuration || "q") {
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
      const start = chosen.location?.tick ?? chosen.reference.off.tick, end = start + durationTicks(nextDuration);
      if (requiresSequentialInsert(context.midiDocument,context.scoreTrack,start,end-start)) {
        const before=selectionSnapshot(), after={ids:[],primary:null,anchor:null,cursor:null};
        const change=prepareSequentialInsert(context.midiDocument,context.scoreTrack,{tick:start,duration:end-start,channel:chosen.location?.channel ?? (chosen.reference.on.data[0]&15),pitch:Math.round(nextMidi),velocity:chosen.reference?.on.data[2] ?? 100});
        if (context.playbackState.status!=='stopped') stopPlayback({resetIndex:false,rerender:false});
        context.midiHistory.trackChange(change,before,after);
        const rank=context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick:end,order:-Infinity}});
        after.cursor={...cursorSnapshotAt(rank),tick:end}; restoreSelection(after); rebuildScoreView(); renderSheetMusic(); refreshNoteHighlights();
        context.insertionPitch=nextMidi; scrollCaretIntoView?.(); syncMidiDirty(); syncMIDIToolbarState();
        if (context.statusDiv) context.statusDiv.textContent='Inserted note and shifted later events in this track.';
        return;
      }
      if (context.midiDocument.notes.some(item => item.track === context.scoreTrack && !item.on.deleted && !item.off.deleted && item.on.tick < end && item.off.tick > start)) throw Error('Insertion would overlap a sounding note; choose an empty interval.');
      if (liveRests(context.midiDocument,context.scoreTrack).some(rest => rest.tick < end && rest.tick + rest.ticks > start)) throw Error('Insertion would overlap an authored rest; delete it first.');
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
    const restResult = restCommands.deleteSelection(); if (restResult !== null) return restResult;
    const crossTrack = deleteCrossTrackSelection();
    if (crossTrack !== null) return crossTrack;
    const selected = getSelectedIndices();
    if (selected.length) return Boolean(deleteSelectedNotes(selected, backward));
    if (!selection.state.ids.size) {
      const tick=context.insertionCursor?.tick;
      const rest=orderedMusicalEvents(context.midiDocument,context.scoreTrack).find(item=>item.rest && (backward ? item.end===tick : item.tick===tick))?.rest;
      if (rest) { selection.selectRest(rest); return Boolean(restCommands.deleteSelection()); }
    }
    const position = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!position || position.track !== context.scoreTrack) return false;
    const group = onsetGroup(context.midiDocument, context.scoreTrack, backward ? position.rank - 1 : position.rank);
    if (!group) return false;
    return Boolean(deleteSelectedNotes(Array.from({ length: group.end - group.start }, (_, i) => group.start + i), backward));
  }
  function backspaceNote() { return deleteAtCursor(true); }

  function deleteSelectedNotes(indices = getSelectedIndices(), backspace = false) {
    if (!context.trackVisibility.isVisible(context.scoreTrack)) return;
    const restResult = restCommands.deleteSelection(); if (restResult !== null) return restResult;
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
    if (!indices.length && !selection.state.ids.size) {
      context.entryDuration = duration;
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:duration }));
      return true;
    }
    const rests = restCommands.selectedRests(), notes = [...selection.state.ids].map(id => context.midiDocument.noteOrder.byId(id)).filter(Boolean);
    if (notes.length + rests.length !== selection.state.ids.size || [...notes,...rests].some(note => !context.trackVisibility.isVisible(note.track))) { reportMidiEditError(Error('Show all selected tracks before changing duration.')); return; }
    const crossTrack = [...notes,...rests].some(note => note.track !== context.scoreTrack);
    const before = selectionSnapshot(), after={...before,ids:[...before.ids]};
    try {
      const ticks = durationTicks(duration);
      for (const note of notes) {
        if (ticks <= note.off.tick - note.on.tick) continue;
        if (context.midiDocument.notes.some(other => other !== note && other.track === note.track && !other.on.deleted && !other.off.deleted && other.on.tick > note.on.tick && other.on.tick < note.on.tick + ticks && other.on.tick >= note.off.tick)) throw Error('Duration would overlap a later note; shorten it or move the later note first.');
      }
      const changedRests=rests.filter(rest => rest.duration !== duration);
      const specs=changedRests.map(rest=>rest.inferred ? {track:rest.track,tick:rest.tick,channel:rest.channel,duration} : {rest,duration});
      const changed = context.midiHistory.edit(notes.map(note => ({ note, duration: ticks })), before, after, null, specs);
      if (!changed) return;
      for (const rest of changedRests.filter(item=>item.inferred)) {
        const created=context.midiDocument.rests.find(item=>!item.deleted && item.track===rest.track && item.tick===rest.tick && item.duration===duration);
        if (!created) throw Error('Materialized rest was not found after the edit.');
        after.ids=after.ids.map(id=>id===rest.id ? created.id : id);
        if (after.primary===rest.id) after.primary=created.id;
        if (after.anchor===rest.id) after.anchor=created.id;
      }
    } catch (err) { reportMidiEditError(err); return; }
    for (const index of indices) {
      const existing = context.currentNotesData[index];
      if (existing) existing.duration = duration;
    }
    if (crossTrack || rests.length) { rebuildScoreView(); restoreSelection(after); renderSheetMusic(); }
    else updateDurationSystems(indices);
    context.entryDuration = duration;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:duration }));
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

  return { insertNote, backspaceNote, deleteAtCursor, insertRest:restCommands.insertRest, deleteSelectedNotes, setSelectedDuration, setClef };
}
