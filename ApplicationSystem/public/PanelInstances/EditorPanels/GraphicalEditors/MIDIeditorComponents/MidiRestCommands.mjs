// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRestCommands.mjs
// This module connects authored rests to the owning editor's canonical history, selection, and score refresh operations. It performs non-ripple creation and mixed-selection deletion without creating sounding MIDI notes.
import { prepareRestChange } from './MidiRests.mjs';
import { requiresSequentialInsert, prepareSequentialInsert } from './MidiSequentialInsert.mjs';
import { resolveRest } from './MidiInferredRests.mjs';
import { ticksForRest } from './MidiRests.mjs';
import { splitCustomDuration } from './MidiTempo.mjs';

export function createMidiRestCommands(context, actions) {
  const { selection, selectionSnapshot, cursorSnapshotAt, restoreSelection, renderSheetMusic,
    refreshNoteHighlights, scrollCaretIntoView, syncMidiDirty, syncMIDIToolbarState, reportMidiEditError, rebuildScoreView, stopPlayback } = actions;
  function selectedRests() { return [...selection.state.ids].map(id=>resolveRest(context.midiDocument,id)).filter(Boolean); }
  function insertRest(value=null) {
    if (!context.trackVisibility.isVisible(context.scoreTrack) || !context.insertionCursor) return;
    try {
      const before = selectionSnapshot(), start = context.insertionCursor.tick;
      const notation=typeof value==='string'?value:context.entryDuration || 'q', duration=typeof value==='number'?value:actions.durationTicks(notation), channel=context.insertionCursor.channel ?? 0;
      const symbols=typeof value==='number'?splitCustomDuration(duration,context.midiDocument.division,context.midiDocument,start):[notation];
      const sequential=requiresSequentialInsert(context.midiDocument,context.scoreTrack,start,duration);
      let at=start;const specs=symbols.map(symbol=>{const spec={track:context.scoreTrack,tick:at,duration:symbol,channel};at+=ticksForRest(context.midiDocument,symbol);return spec;});
      const change = sequential ? prepareSequentialInsert(context.midiDocument,context.scoreTrack,{tick:start,duration,notation:symbols,channel}) : prepareRestChange(context.midiDocument,specs);
      if (sequential && context.playbackState.status!=='stopped') stopPlayback({resetIndex:false,rerender:false});
      const tick = start + duration;
      const rank = context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick,order:-Infinity}});
      const after = {ids:[],primary:null,anchor:null,cursor:{...cursorSnapshotAt(rank),tick}};
      context.midiHistory.trackChange(change,before,after);
      if (sequential) rebuildScoreView();
      restoreSelection(after); renderSheetMusic(); refreshNoteHighlights(); scrollCaretIntoView?.(); syncMidiDirty(); syncMIDIToolbarState();
      if (context.statusDiv) context.statusDiv.textContent = sequential ? 'Rest inserted; later events in this track moved.' : 'Rest entered; existing events were not moved.';
      return true;
    } catch (error) { reportMidiEditError(error); return false; }
  }
  function deleteSelection() {
    const rests = selectedRests(); if (!rests.length) return null;
    const doc = context.midiDocument, notes = [...selection.state.ids].map(id => doc.noteOrder.byId(id)).filter(Boolean);
    if ([...rests,...notes].some(event => !context.trackVisibility.isVisible(event.track))) { reportMidiEditError(Error('Show all selected tracks before deleting events.')); return false; }
    try {
      if (context.playbackState.status !== 'stopped') stopPlayback({resetIndex:false,rerender:false});
      const before = selectionSnapshot(), earliest = Math.min(...rests.filter(rest => rest.track === context.scoreTrack).map(rest => rest.tick), ...notes.filter(note => note.track === context.scoreTrack).map(note => note.on.tick));
      const tick = Number.isFinite(earliest) ? earliest : before.cursor.tick;
      const rank = doc.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick,order:-Infinity}});
      const after = {ids:[],primary:null,anchor:null,cursor:{...cursorSnapshotAt(rank),tick}};
      const specs=rests.map(rest => {
        if (!rest.inferred) return {rest,delete:true};
        if (ticksForRest(doc,rest.duration)!==rest.ticks) throw Error('This inferred measure rest cannot be represented exactly.');
        return {track:rest.track,tick:rest.tick,duration:rest.duration,channel:rest.channel,suppressed:true};
      });
      context.midiHistory.edit(notes.map(note => ({note,delete:true})),before,after,{mode:context.combinedLyricMode,activeVerse:context.midiVerseActions?.activeVerse},specs);
      restoreSelection(after); rebuildScoreView(); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState();
      if (context.statusDiv) context.statusDiv.textContent = 'Deleted selected events without moving later events.';
      return true;
    } catch (error) { reportMidiEditError(error); return false; }
  }
  return { insertRest, deleteSelection, selectedRests };
}
