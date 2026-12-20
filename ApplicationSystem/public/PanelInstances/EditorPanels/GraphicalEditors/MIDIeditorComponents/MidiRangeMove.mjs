// Move a range as one history transaction, rejecting collisions without leaving a partial cut.
import { copyMidiRange, prepareMidiRangePaste } from './MidiRangeClipboard.mjs';
import { prepareMidiRangeCut } from './MidiRangeCut.mjs';
export function moveMidiRange(state,actions,destination) {
  const source=state.midiRange,doc=state.midiDocument;
  try {
    if(!source||!destination?.tracks?.length||destination.start<0||destination.tracks.some(track=>!track||!state.trackVisibility.isVisible(track)))throw Error('Choose visible destination tracks and a valid time.');
    if(destination.start<source.end&&destination.end>source.start&&destination.tracks.some(track=>source.tracks.includes(track)))throw Error('The source and destination ranges overlap.');
    const text=copyMidiRange(doc,source,state.combinedLyricMode,state.midiVerseActions?.activeVerse);
    prepareMidiRangePaste(doc,destination.tracks[0],destination.start,text,track=>state.trackVisibility.isVisible(track),{validateOnly:true});
    const cut=prepareMidiRangeCut(doc,source,state.combinedLyricMode,state.midiVerseActions?.activeVerse);let paste=null;
    const transaction={kind:'rangeMove',track:destination.tracks[0],apply(forward){
      if(forward){
        const previous=doc.modified,modified=new Map(doc.tracks.map(track=>[track,track.modified]));
        if(cut)cut.apply(true);
        try {if(!paste)paste=prepareMidiRangePaste(doc,destination.tracks[0],destination.start,text,track=>state.trackVisibility.isVisible(track));paste.apply(true);}
        catch(error){if(cut)cut.apply(false);doc.modified=previous;for(const [track,value] of modified)track.modified=value;throw error;}
      } else {
        paste.apply(false);try{cut?.apply(false);}catch(error){paste.apply(true);throw error;}
      }
    }};
    const snapshot=actions.selectionSnapshot(),before={...snapshot,midiRange:source},after={...snapshot,midiRange:destination};
    if(state.playbackState.status!=='stopped')actions.stopPlayback?.({resetIndex:false,rerender:false});
    state.midiHistory.trackChange(transaction,before,after);state.midiRange=destination;actions.rebuildAfterDrag();actions.syncMidiDirty();actions.syncMIDIToolbarState();
    if(state.statusDiv)state.statusDiv.textContent='Moved the selected musical range.';
    return true;
  }catch(error){actions.reportMidiEditError(error);return false;}
}
