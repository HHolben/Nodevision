// Cut range content without shifting the timeline, recording notes, lyrics, rests and slurs atomically.
import { planMidiErase } from './MidiErase.mjs';
import { prepareRestChange } from './MidiRests.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { melismasForTrack } from './MidiMelisma.mjs';
import { prepareSlurNoteEdits } from './MidiSlurs.mjs';

export function prepareMidiRangeCut(doc,range,mode='notes',activeVerse=()=> '1') {
  const notes=doc.notes.filter(note=>range.tracks.includes(note.track)&&!note.on.deleted&&!note.off.deleted&&note.on.tick<range.end&&note.off.tick>range.start);
  if(notes.some(note=>note.on.tick<range.start||note.off.tick>range.end))throw Error('The cut range crosses a note boundary.');
  const changes=notes.map(note=>({note,delete:true})),rests=prepareRestChange(doc,planMidiErase(doc,notes),changes),slurs=prepareSlurNoteEdits(doc,changes),events=new Map();
  for(const note of notes)for(const event of [note.on,note.off])events.set(event,note.track);
  if(mode!=='notes')for(const track of range.tracks){
    const associations=lyricVerseAssociations(track),extensions=melismasForTrack(track);
    for(const lyric of lyricsForTrack(track)) {
      const extension=extensions.get(lyric.event),eligible=mode!=='active'||lyric.verseId===activeVerse(track);
      if(!eligible)continue;
      if(extension&&lyric.tick<range.start&&extension.end>range.start||extension&&lyric.tick<range.end&&extension.end>range.end)throw Error('The cut range crosses a lyric extension.');
      if(lyric.tick<range.start||lyric.tick>=range.end)continue;
      for(const event of [lyric.event,associations.get(lyric.event)?.marker,extension?.marker].filter(Boolean))events.set(event,track);
    }
  }
  if(!events.size)return null;
  const records=[...events].map(([event,track])=>({event,track,tick:event.tick,order:event.order,data:Array.from(event.data)}));
  return {kind:'rangeCut',track:range.tracks[0],apply(forward){
    for(const item of records)if(!doc.tracks.includes(item.track)||!item.track.events.includes(item.event)||item.event.tick!==item.tick||item.event.order!==item.order||String(item.event.data)!==String(item.data)||!!item.event.deleted===forward)throw Error('Range cut history no longer matches the score.');
    rests?.validate(forward);slurs?.validate(forward);
    for(const item of records){item.event.deleted=forward;item.track.modified=true;}
    rests?.apply(forward);slurs?.apply(forward);doc.modified=true;
  }};
}
