// A track-local time removal transaction; global tempo and meter events stay at their original ticks.
import { liveRests } from './MidiRests.mjs';
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
import { slursForTrack, slurData } from './MidiSlurs.mjs';
import { MidiIntervalIndex } from './MidiIntervalIndex.mjs';

function fixedMetadata(event) {
  const d=event.data;if(d[0]===255 && [0x51,0x58,0x59,0x03,0x04].includes(d[1]))return true;
  if(d[0]!==255 || d[1]!==127)return false;
  const text=String.fromCharCode(...d.slice(3));
  return text.includes('Nodevision:verses:1:') || text.includes('Nodevision:notation:1:clef:') || text.includes('Nodevision:notation:1:visibility:');
}
export function prepareRippleDelete(doc, track, start, end, {notes=null,rests=null,mode='notes',activeVerse='1',intervals=null}={}) {
  if(!doc.tracks.includes(track)||!track.endEvent||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=end||end>track.endEvent.tick)throw Error('Choose a complete interval within one track.');
  const ranges=(intervals || [[start,end]]).map(([a,b])=>[a,b]).sort((a,b)=>a[0]-b[0]);
  if(!ranges.length || ranges.some(([a,b],i)=>!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<start||b>end||a>=b||(i>0&&a<ranges[i-1][1])))throw Error('Choose non-overlapping intervals within the track.');
  const allNotes=doc.notes.filter(note=>note.track===track&&!note.on.deleted&&!note.off.deleted),allRests=liveRests(doc,track,{includeSuppressed:true});
  const paired=new Set(allNotes.flatMap(note=>[note.on,note.off]));
  if(track.events.some(event=>!event.deleted&&[0x80,0x90].includes(event.data[0]&0xf0)&&!paired.has(event)))throw Error('Time removal cannot safely move unmatched MIDI notes.');
  const selectedNotes=Boolean(notes?.size);
  if(ranges.some(([a,b])=>(!selectedNotes && allNotes.some(n=>n.on.tick<a&&n.off.tick>a||n.on.tick<b&&n.off.tick>b)) || allRests.some(r=>r.tick<a&&r.tick+r.ticks>a||r.tick<b&&r.tick+r.ticks>b)))throw Error('The deletion boundary crosses a note or rest.');
  if(notes && !selectedNotes && allNotes.some(n=>ranges.some(([a,b])=>n.on.tick>=a&&n.off.tick<=b)))throw Error('Select every note in the time interval.');
  const removed=allNotes.filter(n=>(!notes||notes.has(n))&&ranges.some(([a,b])=>n.on.tick>=a&&n.off.tick<=b)),removedRests=allRests.filter(r=>ranges.some(([a,b])=>r.tick>=a&&r.tick+r.ticks<=b));
  if(rests && removedRests.some(r=>!r.suppressed&&!rests.has(r)))throw Error('Select every authored rest in the time interval.');
  const delta=ranges.reduce((sum,[a,b])=>sum+b-a,0),removedSet=new Set(removed),removedRestSet=new Set(removedRests),updates=new Map(),known=new Set();
  const set=(event,tick=event.tick,deleted=false,data=event.data)=>{known.add(event);updates.set(event,{tick,deleted,data:Array.from(data)});};
  const shift=tick=>tick-ranges.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(tick,b)-a),0);
  for(const note of allNotes) {
    const remove=removedSet.has(note);
    const onset=shift(note.on.tick);
    set(note.on,remove?note.on.tick:onset,remove);
    set(note.off,remove?note.off.tick:selectedNotes?onset+note.off.tick-note.on.tick:shift(note.off.tick),remove);
  }
  if(selectedNotes) {
    const index=new MidiIntervalIndex();
    for(const note of allNotes.filter(n=>!removedSet.has(n))) {
      const onset=updates.get(note.on).tick, offset=updates.get(note.off).tick, channel=note.on.data[0]&15, pitch=note.on.data[1];
      for(const other of index.query(track,channel,pitch,onset,offset)) if(!(other.on.tick<note.off.tick && note.on.tick<other.off.tick))throw Error('Removing this time would overlap notes of the same pitch and channel.');
      index.add(note,{start:onset,end:offset,channel,pitch});
    }
  }
  for(const rest of allRests)set(rest.event,removedRestSet.has(rest)?rest.tick:shift(rest.tick),removedRestSet.has(rest));
  const associations=lyricVerseAssociations(track),extensions=melismasForTrack(track);
  const survivingOnsets=new Set(allNotes.filter(note=>!removedSet.has(note)).map(note=>note.on.tick));
  for(const [lyric,association] of associations) {
    const eligible=mode==='all'||mode==='active'&&association.id===activeVerse;
    const associated=survivingOnsets.has(lyric.tick);
    const deleting=eligible && !associated && ranges.some(([a,b])=>lyric.tick>=a && lyric.tick<b);
    const moving=eligible || associated;
    const lyricTick=moving?shift(lyric.tick):lyric.tick,extension=extensions.get(lyric);
    set(lyric,lyricTick,deleting);if(association.marker)set(association.marker,lyricTick,deleting);
    if(extension) {
      const targetEnd=moving?shift(extension.end):extension.end;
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
      const moving=mode==='all'||mode==='active'&&associations.get(lyric).id===activeVerse||survivingOnsets.has(lyric.tick);
      ending=Math.max(ending,moving?shift(extension.end):extension.end);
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
