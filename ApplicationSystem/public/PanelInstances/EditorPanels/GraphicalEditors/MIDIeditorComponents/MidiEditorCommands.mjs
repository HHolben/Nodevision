// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCommands.mjs
// This module applies note insertion, deletion, duration, and clef commands for one MIDI editor. It uses the canonical document and history transactions while delegating viewport, score, and toolbar updates to the owning editor.
import { resolvedClef } from './MidiClefs.mjs';
import { RHYTHMS } from './MidiRhythm.mjs';
import { cursorInsertion } from './MidiInsertionCursor.mjs';
import { liveRests } from './MidiRests.mjs';
import { createMidiRestCommands } from './MidiRestCommands.mjs';
import { requiresSequentialInsert, prepareSequentialInsert } from './MidiSequentialInsert.mjs';
import { orderedMusicalEvents, resolveRest } from './MidiInferredRests.mjs';
import { planMidiErase } from './MidiErase.mjs';
import { prepareRippleDelete } from './MidiRippleDelete.mjs';
import { prepareDurationRipple } from './MidiDurationRipple.mjs';
import { diatonicStaffPitch, midiKeyChanges } from './MidiKeySignatures.mjs';
import { editMidiRange } from './MidiRangeEdits.mjs';
import { splitCustomDuration } from './MidiTempo.mjs';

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
    const customTicks=typeof duration==='number' ? duration : null;
    if(customTicks!==null && (!Number.isSafeInteger(customTicks)||customTicks<1)) {reportMidiEditError(Error('Invalid custom duration.'));return false;}
    if(customTicks===null)context.entryDuration = DURATION_VALUES.has(duration) ? duration : "q";
    const baseMidi = selection.state.index >= 0 && context.currentNotesData[selection.state.index] && !context.currentNotesData[selection.state.index].rest
      ? context.currentNotesData[selection.state.index].midi
      : context.insertionPitch;
    const nextMidi = midi !== null && Number.isFinite(Number(midi)) ? Number(midi) : baseMidi;
    const nextDuration = DURATION_VALUES.has(duration) ? duration : "q";

    const anchor = viewportAnchor();
    let note;
    try {
      const chosen = selection.state.index >= 0 ? {reference: context.currentNotesData[selection.state.index].note, location:null} : cursorInsertion(context.midiDocument, context.insertionCursor);
      const ticks=customTicks ?? durationTicks(nextDuration), start = chosen.location?.tick ?? chosen.reference.off.tick, end = start + ticks;
      if(customTicks!==null)splitCustomDuration(customTicks,context.midiDocument.division,context.midiDocument,start);
      if (requiresSequentialInsert(context.midiDocument,context.scoreTrack,start,end-start)) {
        const before=selectionSnapshot(), after={ids:[],primary:null,anchor:null,cursor:null};
        const change=prepareSequentialInsert(context.midiDocument,context.scoreTrack,{tick:start,duration:end-start,channel:chosen.location?.channel ?? (chosen.reference.on.data[0]&15),pitch:Math.round(nextMidi),velocity:chosen.reference?.on.data[2] ?? 100});
        if (context.playbackState.status!=='stopped') stopPlayback({resetIndex:false,rerender:false});
        context.midiHistory.trackChange(change,before,after);
        const rank=context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick:end,order:-Infinity}});
        after.cursor={...cursorSnapshotAt(rank),tick:end}; restoreSelection(after); rebuildScoreView(); renderSheetMusic(); refreshNoteHighlights();
        context.insertionPitch=nextMidi; scrollCaretIntoView?.(); syncMidiDirty(); syncMIDIToolbarState();
        if (context.statusDiv) context.statusDiv.textContent='Inserted note and shifted later events in this track.';
        return true;
      }
      if (context.midiDocument.notes.some(item => item.track === context.scoreTrack && !item.on.deleted && !item.off.deleted && item.on.tick < end && item.off.tick > start)) throw Error('Insertion would overlap a sounding note; choose an empty interval.');
      if (liveRests(context.midiDocument,context.scoreTrack).some(rest => rest.tick < end && rest.tick + rest.ticks > start)) throw Error('Insertion would overlap an authored rest; delete it first.');
      note = context.midiHistory.insert(chosen.reference, Math.round(nextMidi), ticks, selectionSnapshot(), chosen.location,
        note => ({ ids:[], primary:null, anchor:null, cursor:cursorSnapshotAt(context.midiDocument.noteOrder.rank(note)+1) }));
    }
    catch (err) { reportMidiEditError(err); return; }
    const rank = context.midiDocument.noteOrder.rank(note);
    updateStructureView(rank, 0, [note], anchor);
    if (context.statusDiv) context.statusDiv.textContent = "Note inserted.";
    context.insertionPitch = nextMidi;
    if (customTicks===null && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:nextDuration }));
    restoreSelection({ ids: [], primary: null, anchor: null, cursor:cursorSnapshotAt(rank+1) });
    refreshNoteHighlights();
    scrollNoteIntoView(rank, { behavior: 'auto' });
    scrollCaretIntoView?.();
    syncMidiDirty();
    syncMIDIToolbarState();
    return true;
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
    if(context.midiMouseTool==='midi-range' && context.midiRange)return editMidiRange(context,actions,false);
    const doc=context.midiDocument, ids=[...selection.state.ids];
    let notes=ids.map(id=>doc.noteOrder.byId(id)).filter(Boolean);
    const rests=ids.map(id=>resolveRest(doc,id)).filter(Boolean);
    if ([...notes,...rests].some(item=>!context.trackVisibility.isVisible(item.track))) { reportMidiEditError(Error('Show selected tracks before erasing events.'));return false; }
    if (!ids.length) {
      const tick=context.insertionCursor?.tick;if(!Number.isFinite(tick))return false;
      const events=orderedMusicalEvents(doc,context.scoreTrack);
      const candidates=events.filter(item=>backward?item.end<=tick:item.tick>=tick);
      const target=backward ? candidates.sort((a,b)=>b.end-a.end || b.tick-a.tick)[0] : candidates[0];
      if (!target || target.rest)return false;
      notes=events.filter(item=>item.note && item.tick===target.tick).map(item=>item.note);
    }
    if (!notes.length)return false;
    try {
      const specs=planMidiErase(doc,notes),before=selectionSnapshot(),activeTicks=notes.filter(note=>note.track===context.scoreTrack).map(note=>note.on.tick),tick=activeTicks.length ? Math.min(...activeTicks) : before.cursor?.tick ?? 0;
      const rank=doc.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick,order:-Infinity}});
      const after={ids:[],primary:null,anchor:null,cursor:{...cursorSnapshotAt(rank),tick}};
      if(context.playbackState.status!=='stopped')stopPlayback({resetIndex:false,rerender:false});
      context.midiHistory.edit(notes.map(note=>({note,delete:true})),before,after,{mode:context.combinedLyricMode,activeVerse:context.midiVerseActions?.activeVerse},specs);
      rebuildScoreView();restoreSelection(after);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
      if(context.statusDiv)context.statusDiv.textContent='Erased notes into silence without moving later events.';
      return true;
    } catch(error) {reportMidiEditError(error);return false;}
  }
  function backspaceNote() { return deleteAtCursor(true); }

  function transposeSelectedNotes(direction) {
    const notes=[...selection.state.ids].map(id=>context.midiDocument?.noteOrder.byId(id)).filter(Boolean);
    if (!notes.length) return false;
    try {
      if (notes.some(note=>!context.trackVisibility.isVisible(note.track))) throw Error('Show the selected tracks before moving notes.');
      const keys=midiKeyChanges(context.midiDocument),changes=notes.map(note=>({note,pitch:diatonicStaffPitch(keys,note.on.data[1],note.on.tick,direction)}));
      if (changes.some(change=>change.pitch<0 || change.pitch>127)) throw Error('The selected notes cannot move beyond the MIDI pitch range.');
      const before=selectionSnapshot();
      if (context.playbackState.status!=='stopped') stopPlayback({resetIndex:false,rerender:false});
      context.midiHistory.edit(changes,before,before);
      rebuildScoreView();restoreSelection(before);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
      const primary=changes.find(change=>change.note.id===before.primary) || changes[0];actions.previewNoteEntry?.({midi:primary.pitch});
    } catch (error) { reportMidiEditError(error); }
    return true;
  }

  function rippleDelete(backward=false) {
    const doc=context.midiDocument;if(!doc || !context.trackVisibility.isVisible(context.scoreTrack))return false;
    if(context.midiMouseTool==='midi-range' && context.midiRange)return editMidiRange(context,actions,true);
    const ids=[...selection.state.ids],notes=ids.map(id=>doc.noteOrder.byId(id)).filter(Boolean),rests=ids.map(id=>resolveRest(doc,id)).filter(Boolean);
    let targets=[...notes.map(note=>({track:note.track,tick:note.on.tick,end:note.off.tick,note})),...rests.map(rest=>({track:rest.track,tick:rest.tick,end:rest.tick+rest.ticks,rest}))];
    if(!ids.length){
      const tick=context.insertionCursor?.tick,events=orderedMusicalEvents(doc,context.scoreTrack),candidates=events.filter(item=>backward?item.end<=tick:item.tick>=tick);
      const target=backward?candidates.sort((a,b)=>b.end-a.end||b.tick-a.tick)[0]:candidates[0];
      if(!target)return false;
      targets=target.note?events.filter(item=>item.note&&item.tick===target.tick):[target];
      notes.push(...targets.map(item=>item.note).filter(Boolean));rests.push(...targets.map(item=>item.rest).filter(Boolean));
    }
    if(!targets.length)return false;
    const tracks=new Set(targets.map(item=>item.track || item.note?.track || item.rest?.track));
    if(tracks.size!==1 || !tracks.has(context.scoreTrack)){reportMidiEditError(Error('Structural deletion operates on the active track; select one track at a time.'));return false;}
    const start=Math.min(...targets.map(item=>item.tick)),end=Math.max(...targets.map(item=>item.end));
    try {
      const intervals=targets.map(item=>[item.tick,item.end]).sort((a,b)=>a[0]-b[0]).reduce((merged,range)=>{const last=merged.at(-1);if(last && range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push(range);return merged;},[]);
      const change=prepareRippleDelete(doc,context.scoreTrack,start,end,{notes:new Set(notes),rests:new Set(rests.filter(rest=>!rest.inferred)),intervals,mode:context.combinedLyricMode,activeVerse:context.midiVerseActions?.activeVerse?.(context.scoreTrack)});
      const before=selectionSnapshot(),rank=doc.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick:start,order:-Infinity}}),after={ids:[],primary:null,anchor:null,cursor:{...cursorSnapshotAt(rank),tick:start}};
      if(context.playbackState.status!=='stopped')stopPlayback({resetIndex:false,rerender:false});
      context.midiHistory.trackChange(change,before,after);rebuildScoreView();restoreSelection(after);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
      if(context.statusDiv)context.statusDiv.textContent='Removed time in the active track; other tracks and global meter were unchanged.';
      return true;
    } catch(error){reportMidiEditError(error);return false;}
  }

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
      if (notes.length && !rests.length && !crossTrack && notes.every(note=>note.on.tick===notes[0].on.tick && note.off.tick===notes[0].off.tick)) {
        const change=prepareDurationRipple(context.midiDocument,context.scoreTrack,notes,ticks);
        if (change) {
          if (context.playbackState.status!=='stopped') stopPlayback({resetIndex:false,rerender:false});
          context.midiHistory.trackChange(change,before,after);
          rebuildScoreView();restoreSelection(after);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
        }
        context.entryDuration=duration;
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration',{detail:duration}));
        return true;
      }
      for (const note of notes) {
        if (ticks <= note.off.tick - note.on.tick) continue;
        if (context.midiDocument.notes.some(other => other !== note && other.track === note.track && !other.on.deleted && !other.off.deleted && other.on.tick > note.on.tick && other.on.tick < note.on.tick + ticks && other.on.tick >= note.off.tick)) throw Error('Duration would overlap a later note; shorten it or move the later note first.');
      }
      const changedRests=rests.filter(rest => rest.duration !== duration);
      const specs=changedRests.map(rest=>rest.inferred ? {track:rest.track,tick:rest.tick,channel:rest.channel,duration} : {rest,duration});
      const changed = context.midiHistory.edit(notes.map(note => ({ note, duration: ticks })), before, after, null, specs);
      if (!changed) {
        context.entryDuration = duration;
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:duration }));
        return true;
      }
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

  return { insertNote, backspaceNote, deleteAtCursor, rippleDelete, transposeSelectedNotes, insertRest:restCommands.insertRest, deleteSelectedNotes, setSelectedDuration, setClef };
}
