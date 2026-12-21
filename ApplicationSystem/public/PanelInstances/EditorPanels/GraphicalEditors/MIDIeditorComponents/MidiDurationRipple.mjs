// Resize selected notes and move the subsequent track-local musical events as one history entry.
import { liveRests } from './MidiRests.mjs';
import { eventPolicy } from './MidiSequentialInsert.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { slursForTrack, slurData } from './MidiSlurs.mjs';
import { MidiIntervalIndex } from './MidiIntervalIndex.mjs';

export function prepareDurationRipple(doc, track, selected, duration) {
  if (!doc.tracks.includes(track) || !track.endEvent || !selected.length || !Number.isSafeInteger(duration) || duration < 1) throw Error('Choose notes and a valid duration.');
  const first=selected[0], start=first.on.tick, boundary=first.off.tick, delta=duration-(boundary-start), chosen=new Set(selected);
  if (selected.some(note=>note.track!==track || note.on.deleted || note.off.deleted || note.on.tick!==start || note.off.tick!==boundary)) throw Error('Select notes with the same start and duration to change their timing together.');
  if (!delta) return null;
  const notes=doc.notes.filter(note=>note.track===track && !note.on.deleted && !note.off.deleted), rests=liveRests(doc,track,{includeSuppressed:true});
  if (notes.some(note=>!chosen.has(note) && note.on.tick<boundary && note.off.tick>boundary) || rests.some(rest=>rest.tick<boundary && rest.tick+rest.ticks>boundary)) throw Error('A note or rest crosses the duration change boundary.');
  const paired=new Set(notes.flatMap(note=>[note.on,note.off]));
  if (track.events.some(event=>!event.deleted && [0x80,0x90].includes(event.data[0]&0xf0) && !paired.has(event))) throw Error('Cannot safely shift unmatched MIDI notes.');
  const leftEnds=new Set(notes.filter(note=>!chosen.has(note) && note.on.tick<boundary && note.off.tick===boundary).map(note=>note.off));
  const restEvents=new Set(rests.map(rest=>rest.event)), melismas=melismasForTrack(track), associations=lyricVerseAssociations(track);
  const melismaEvents=new Set([...melismas.values()].map(value=>value.marker));
  const verseMarkers=new Set([...associations.values()].map(value=>value.marker).filter(Boolean));
  const slurs=new Map(slursForTrack(doc,track).map(value=>[value.event,value])), slurEvents=new Set(slurs.keys());
  const melismaByEvent=new Map([...melismas.values()].map(value=>[value.marker,value]));
  const states=[];
  for (const event of track.events) {
    if (event.deleted) continue;
    const policy=leftEnds.has(event) ? 'fixed' : eventPolicy(event,paired,restEvents,melismaEvents,verseMarkers,slurEvents);
    if (event.tick>=boundary && policy==='unsupported') throw Error('Cannot safely shift unsupported timed MIDI events.');
    const tick=event.tick>=boundary && policy==='shift' ? event.tick+delta : event.tick;
    const melisma=melismaByEvent.get(event), slur=slurs.get(event);
    const data=melisma && melisma.end>=boundary ? melismaMarkerData(melisma.end+delta) : slur && slur.end.on.tick>=boundary ? slurData(slur.end.on.tick+delta,slur.start.on.data[1],slur.start.on.data[0]&15,slur.end.on.data[1],slur.end.on.data[0]&15) : Array.from(event.data);
    if (!Number.isSafeInteger(tick) || tick<0 || (melisma && melisma.end>=boundary && melisma.end+delta<tick)) throw Error('Duration change exceeds the supported MIDI timeline.');
    states.push({event,before:{tick:event.tick,data:Array.from(event.data)},after:{tick,data}});
  }
  const endState=states.find(item=>item.event===track.endEvent);
  for (const item of states) if (item!==endState) endState.after.tick=Math.max(endState.after.tick,item.after.tick);
  const projected=new Map(states.map(item=>[item.event,item.after])), index=new MidiIntervalIndex();
  for (const note of notes) {
    const start=projected.get(note.on).tick,end=projected.get(note.off).tick,channel=note.on.data[0]&15,pitch=note.on.data[1];
    if (end<=start) throw Error('Duration change would produce an invalid note.');
    for (const other of index.query(track,channel,pitch,start,end)) {
      if (!(other.on.tick<note.off.tick && note.on.tick<other.off.tick)) throw Error('Duration change would overlap notes of the same pitch and channel.');
    }
    index.add(note,{start,end,channel,pitch});
  }
  const ticks=states.map(item=>item.after.tick).sort((a,b)=>a-b);let previous=0;
  for (const tick of ticks) { if (!Number.isSafeInteger(tick) || tick-previous>0x0fffffff) throw Error('Duration change exceeds the MIDI delta-time limit.'); previous=tick; }
  const matches=(event,state)=>!event.deleted && event.tick===state.tick && String(event.data)===String(state.data);
  const known=new Set(states.map(item=>item.event));
  return {kind:'durationRipple',track,apply(forward) {
    const present=new Set(track.events);
    if (!doc.tracks.includes(track) || states.some(item=>!present.has(item.event) || !matches(item.event,forward?item.before:item.after)) || track.events.some(event=>!event.deleted&&!known.has(event))) throw Error('Duration history no longer matches the score.');
    for (const item of states) {const value=forward?item.after:item.before;item.event.tick=value.tick;if(String(item.event.data)!==String(value.data))item.event.data=value.data.slice();}
    track.modified=doc.modified=true;
  }};
}
