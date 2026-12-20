// A track-local time removal transaction; global tempo and meter events stay at their original ticks.
import { liveRests } from './MidiRests.mjs';
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
import { slursForTrack, slurData } from './MidiSlurs.mjs';

function fixedMetadata(event) {
  const d=event.data;if(d[0]===255 && [0x51,0x58,0x59,0x03,0x04].includes(d[1]))return true;
  if(d[0]!==255 || d[1]!==127)return false;
  const text=String.fromCharCode(...d.slice(3));
  return text.includes('Nodevision:verses:1:') || text.includes('Nodevision:notation:1:clef:') || text.includes('Nodevision:notation:1:visibility:');
}
export function prepareRippleDelete(doc, track, start, end, {notes=null,rests=null,mode='notes',activeVerse='1'}={}) {
  if(!doc.tracks.includes(track)||!track.endEvent||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||end>track.endEvent.tick)throw Error('Choose a complete interval within one track.');
  const allNotes=doc.notes.filter(note=>note.track===track&&!note.on.deleted&&!note.off.deleted),allRests=liveRests(doc,track,{includeSuppressed:true});
  const paired=new Set(allNotes.flatMap(note=>[note.on,note.off]));
  if(track.events.some(event=>!event.deleted&&[0x80,0x90].includes(event.data[0]&0xf0)&&!paired.has(event)))throw Error('Time removal cannot safely move unmatched MIDI notes.');
  if(allNotes.some(n=>n.on.tick<start&&n.off.tick>start||n.on.tick<end&&n.off.tick>end) || allRests.some(r=>r.tick<start&&r.tick+r.ticks>start||r.tick<end&&r.tick+r.ticks>end))throw Error('The deletion boundary crosses a note or rest.');
  const removed=allNotes.filter(n=>n.on.tick>=start&&n.off.tick<=end),removedRests=allRests.filter(r=>r.tick>=start&&r.tick+r.ticks<=end);
  if(notes && removed.some(n=>!notes.has(n)))throw Error('Select every note and chord tone in the time interval.');
  if(rests && removedRests.some(r=>!r.suppressed&&!rests.has(r)))throw Error('Select every authored rest in the time interval.');
  const delta=end-start,removedSet=new Set(removed),removedRestSet=new Set(removedRests),updates=new Map(),known=new Set();
  const set=(event,tick=event.tick,deleted=false,data=event.data)=>{known.add(event);updates.set(event,{tick,deleted,data:Array.from(data)});};
  const shift=tick=>tick>=end?tick-delta:tick;
  for(const note of allNotes) {
    const remove=removedSet.has(note);
    for(const event of [note.on,note.off])set(event,remove?event.tick:shift(event.tick),remove);
  }
  for(const rest of allRests)set(rest.event,removedRestSet.has(rest)?rest.tick:shift(rest.tick),removedRestSet.has(rest));
  const associations=lyricVerseAssociations(track),extensions=melismasForTrack(track);
  for(const [lyric,association] of associations) {
    const eligible=mode==='all'||mode==='active'&&association.id===activeVerse;
    const deleting=eligible && lyric.tick>=start && lyric.tick<end;
    const lyricTick=eligible?shift(lyric.tick):lyric.tick,extension=extensions.get(lyric);
    set(lyric,lyricTick,deleting);if(association.marker)set(association.marker,lyricTick,deleting);
    if(extension) {
      const targetEnd=eligible?(extension.end>=end?extension.end-delta:extension.end>start?start:extension.end):extension.end;
      const removeMarker=deleting||targetEnd<=lyricTick;
      set(extension.marker,lyricTick,removeMarker,removeMarker?extension.marker.data:melismaMarkerData(targetEnd));
    }
  }
  for(const slur of slursForTrack(doc,track)) {
    const deleting=removedSet.has(slur.start)||removedSet.has(slur.end),first=shift(slur.start.on.tick),last=shift(slur.end.on.tick);
    set(slur.event,deleting?slur.event.tick:first,deleting,deleting?slur.event.data:slurData(last,slur.start.on.data[1],slur.start.on.data[0]&15,slur.end.on.data[1],slur.end.on.data[0]&15));
  }
  for(const event of track.events) {
    if(event.deleted||known.has(event)||event===track.endEvent)continue;
    if(fixedMetadata(event) || event.tick===0 && event.data[0]>=0xa0 && event.data[0]<0xf0) {set(event);continue;}
    if(event.tick>=start)throw Error('This interval contains unsupported timed MIDI metadata; no events were changed.');
    set(event);
  }
  let ending=Math.max(start,track.endEvent.tick-delta);
  for(const [event,value] of updates)if(!value.deleted)ending=Math.max(ending,value.tick);
  for(const [lyric,extension] of extensions) {
    const marker=updates.get(extension.marker), owner=updates.get(lyric);
    if(marker && !marker.deleted && owner && !owner.deleted) {
      const eligible=mode==='all'||mode==='active'&&associations.get(lyric).id===activeVerse;
      ending=Math.max(ending,eligible?(extension.end>=end?extension.end-delta:extension.end>start?start:extension.end):extension.end);
    }
  }
  set(track.endEvent,ending);
  const ordered=[...updates].filter(([,v])=>!v.deleted).sort((a,b)=>a[1].tick-b[1].tick||a[0].order-b[0].order).map(([event])=>event);
  for(const [lyric,association] of associations) {
    if(updates.get(lyric)?.deleted)continue;
    const i=ordered.indexOf(lyric),extension=extensions.get(lyric);
    if(association.marker&&ordered[i-1]!==association.marker||extension&&!updates.get(extension.marker)?.deleted&&ordered[i+1]!==extension.marker)throw Error('Deleting this time would conflict with lyric metadata.');
  }
  const records=[...updates].map(([event,after])=>({event,before:{tick:event.tick,deleted:!!event.deleted,data:Array.from(event.data)},after}));
  const matches=(e,s)=>e.tick===s.tick&&!!e.deleted===s.deleted&&String(e.data)===String(s.data);
  return {kind:'rippleDelete',track,apply(forward){
    if(!doc.tracks.includes(track) || records.some(item=>!track.events.includes(item.event)||!matches(item.event,forward?item.before:item.after)) || track.events.some(event=>!event.deleted&&!updates.has(event)))throw Error('Deletion history no longer matches the score.');
    for(const item of records){const value=forward?item.after:item.before;item.event.tick=value.tick;item.event.deleted=value.deleted;if(String(item.event.data)!==String(value.data))item.event.data=value.data.slice();}
    track.modified=doc.modified=true;
  }};
}
