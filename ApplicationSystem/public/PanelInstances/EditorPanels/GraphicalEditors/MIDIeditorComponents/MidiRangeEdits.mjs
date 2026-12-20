// Apply interval edits across explicit tracks using the same document history as note edits.
import { planMidiErase } from './MidiErase.mjs';
import { prepareRippleDelete } from './MidiRippleDelete.mjs';

export function editMidiRange(state,actions,structural=false) {
  const range=state.midiRange,doc=state.midiDocument;if(!range||!doc)return false;
  try {
    if(range.tracks.some(track=>!state.trackVisibility.isVisible(track)))throw Error('Show selected tracks before editing the range.');
    const notes=doc.notes.filter(note=>range.tracks.includes(note.track)&&!note.on.deleted&&!note.off.deleted&&note.on.tick<range.end&&note.off.tick>range.start);
    if(notes.some(note=>note.on.tick<range.start||note.off.tick>range.end))throw Error('The selected range crosses a note boundary.');
    const before={...actions.selectionSnapshot(),midiRange:range},rank=doc.noteOrder.insertionRank({track:state.scoreTrack,id:-1,on:{tick:range.start,order:-Infinity}}),after={ids:[],primary:null,anchor:null,cursor:{...actions.cursorSnapshotAt(rank),tick:range.start},midiRange:null};
    if(structural) {
      const changes=range.tracks.filter(track=>(track.endEvent?.tick ?? 0)>range.start).map(track=>prepareRippleDelete(doc,track,range.start,Math.min(range.end,track.endEvent.tick),{mode:state.combinedLyricMode,activeVerse:state.midiVerseActions?.activeVerse?.(track)}));
      if(!changes.length)return false;
      const transaction={kind:'rippleDelete',track:state.scoreTrack,apply(forward){
        const ordered=forward?changes:[...changes].reverse(),applied=[];
        try{for(const change of ordered){change.apply(forward);applied.push(change);}}catch(error){for(const change of applied.reverse())change.apply(!forward);throw error;}
      }};
      if(state.playbackState.status!=='stopped')actions.stopPlayback({resetIndex:false,rerender:false});
      state.midiHistory.trackChange(transaction,before,after);
    } else {
      if(!notes.length)return false;
      const specs=planMidiErase(doc,notes);
      if(state.playbackState.status!=='stopped')actions.stopPlayback({resetIndex:false,rerender:false});
      state.midiHistory.edit(notes.map(note=>({note,delete:true})),before,after,{mode:state.combinedLyricMode,activeVerse:state.midiVerseActions?.activeVerse},specs);
    }
    state.midiRange=null;actions.rebuildScoreView();actions.restoreSelection(after);actions.renderSheetMusic();actions.syncMidiDirty();actions.syncMIDIToolbarState();
    if(state.statusDiv)state.statusDiv.textContent=structural?'Removed the interval on selected tracks; global meter was unchanged.':'Erased notes in the selected interval.';
    return true;
  } catch(error){actions.reportMidiEditError(error);return false;}
}
