// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSequentialInsert.mjs
// This module prepares an atomic track-local insertion of musical time, including sounding events, authored rests, lyrics, and melisma endpoints. It refuses ambiguous timed metadata and notes crossing the insertion boundary instead of altering unrelated tracks or global meter.
import { observeInsertedMidiNote } from './MidiIntervalIndex.mjs';
import { liveRests, makeAuthoredRest, ticksForRest } from './MidiRests.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { slursForTrack, slurData } from './MidiSlurs.mjs';

function metadataText(event) {
  const data=event.data; if (data[0]!==255 || data[1]!==127) return '';
  let index=2, length=0, byte, count=0;
  do { if (index>=data.length || ++count>4) return ''; byte=data[index++]; length=length*128+(byte&127); } while (byte&128);
  if (length!==data.length-index || data[index++]!==0x7d) return '';
  return new TextDecoder().decode(Uint8Array.from(data.slice(index)));
}
export function eventPolicy(event, paired, restEvents, melismaEvents, verseMarkers, slurEvents) {
  if (paired.has(event) || restEvents.has(event) || melismaEvents.has(event) || verseMarkers.has(event) || slurEvents.has(event)) return 'shift';
  const d=event.data;
  if (d[0]===255 && [0x2f,0x05].includes(d[1])) return 'shift';
  if (d[0]===255 && [0x51,0x58,0x59,0x03,0x04].includes(d[1])) return 'fixed';
  const text=metadataText(event);
  if (text.startsWith('Nodevision:verses:1:') || text.startsWith('Nodevision:notation:1:clef:') || text.startsWith('Nodevision:notation:1:visibility:')) return 'fixed';
  return 'unsupported';
}
export function requiresSequentialInsert(doc, track, tick) {
  return (track.endEvent?.tick ?? 0)>tick || doc.notes.some(note=>note.track===track && !note.on.deleted && !note.off.deleted && note.on.tick>=tick) ||
    liveRests(doc,track).some(rest=>rest.tick>=tick);
}
export function prepareSequentialInsert(doc, track, {tick,duration,channel=0,pitch=null,notation=null,velocity=100}) {
  if (!doc.tracks.includes(track) || !track.endEvent || doc.division&0x8000 || !Number.isSafeInteger(tick) || tick<0 || !Number.isSafeInteger(duration) || duration<1 || !Number.isInteger(channel) || channel<0 || channel>15) throw Error('Invalid insertion position or duration.');
  if (track.events.some(event=>!event.deleted && event!==track.endEvent && event.tick>track.endEvent.tick)) throw Error('Insertion cannot safely alter a track with events after its end marker.');
  if (pitch!==null && (!Number.isInteger(pitch) || pitch<0 || pitch>127 || !Number.isInteger(velocity) || velocity<1 || velocity>127)) throw Error('Invalid inserted pitch or velocity.');
  const restValues=Array.isArray(notation)?notation:[notation];
  if (pitch===null && (!restValues.length || restValues.some(value=>!Number.isSafeInteger(ticksForRest(doc,value))) || restValues.reduce((sum,value)=>sum+ticksForRest(doc,value),0)!==duration)) throw Error('Invalid inserted rest duration.');
  const notes=doc.notes.filter(note=>note.track===track && !note.on.deleted && !note.off.deleted), rests=liveRests(doc,track,{includeSuppressed:true});
  if (notes.some(note=>note.on.tick<tick && note.off.tick>tick) || rests.some(rest=>rest.tick<tick && rest.tick+rest.ticks>tick)) throw Error('Choose a boundary outside overlapping notes and rests.');
  const paired=new Set(notes.flatMap(note=>[note.on,note.off])), leftEnds=new Set(notes.filter(note=>note.on.tick<tick && note.off.tick===tick).map(note=>note.off)), restEvents=new Set(rests.map(rest=>rest.event));
  if (track.events.some(event=>!event.deleted && [0x80,0x90].includes(event.data[0]&0xf0) && !paired.has(event))) throw Error('Insertion cannot safely shift a track with unmatched notes.');
  const melismas=melismasForTrack(track), melismaEvents=new Set([...melismas.values()].map(item=>item.marker));
  const verseMarkers=new Set([...lyricVerseAssociations(track).values()].map(item=>item.marker).filter(Boolean));
  const melismaByEvent=new Map([...melismas.values()].map(item=>[item.marker,item]));
  const slurs=new Map(slursForTrack(doc,track).map(item=>[item.event,item])),slurEvents=new Set(slurs.keys());
  const changes=[];
  for (const event of track.events) {
    if (event.deleted) continue;
    const melisma=melismaByEvent.get(event);
    const initialChannelEvent=tick===0 && event.tick===0 && event.data[0]>=0xa0 && event.data[0]<0xf0;
    const policy=leftEnds.has(event) || initialChannelEvent ? 'fixed' : eventPolicy(event,paired,restEvents,melismaEvents,verseMarkers,slurEvents);
    if (event.tick>=tick && policy==='unsupported') throw Error('Insertion cannot safely move an unsupported timed MIDI event.');
    const nextTick=event.tick>=tick && policy==='shift' ? event.tick+duration : event.tick;
    const slur=slurs.get(event);
    const nextData=melisma && melisma.end>tick ? melismaMarkerData(melisma.end+duration) : slur && slur.end.on.tick>=tick ? slurData(slur.end.on.tick+duration,slur.start.on.data[1],slur.start.on.data[0]&15,slur.end.on.data[1],slur.end.on.data[0]&15) : event.data.slice();
    if (!Number.isSafeInteger(nextTick) || (melisma && !Number.isSafeInteger(melisma.end+duration))) throw Error('Insertion exceeds the supported MIDI timeline.');
    if (nextTick!==event.tick || String(nextData)!==String(event.data)) changes.push({event,before:{tick:event.tick,data:Array.from(event.data)},after:{tick:nextTick,data:nextData}});
  }
  if (track.endEvent.tick<tick) throw Error('Insertion must be at or before the track end.');
  const projectedTicks=new Map(changes.map(item=>[item.event,item.after.tick]));
  const ticks=track.events.filter(event=>!event.deleted).map(event=>projectedTicks.get(event) ?? event.tick).concat([tick,tick+duration]).sort((a,b)=>a-b);
  let previous=0;
  for (const value of ticks) { if (!Number.isSafeInteger(value) || value-previous>0x0fffffff) throw Error('Insertion exceeds the MIDI delta-time limit.'); previous=value; }
  const originalEvents=new Map(track.events.map(event=>[event,{tick:event.tick,order:event.order,data:Array.from(event.data),deleted:!!event.deleted}]));
  const changedEvents=new Map(changes.map(item=>[item.event,item]));
  let note=null, rest=null, added;
  let newRests=[];
  if (pitch===null) { let at=tick;newRests=restValues.map(value=>{const item=makeAuthoredRest(doc,track,at,value,channel);at+=ticksForRest(doc,value);return item;});rest=newRests[0];added=newRests.map(item=>item.event); }
  else {
    const on={id:doc.nextId++,tick,order:track.nextOrder++,data:[0x90|channel,pitch,velocity],deleted:true};
    const off={id:doc.nextId++,tick:tick+duration,order:track.nextOrder++,data:[0x80|channel,pitch,0],deleted:true};
    note={id:on.id,track,on,off}; added=[on,off];
  }
  let installed=false;
  const addedStates=added.map(event=>({tick:event.tick,order:event.order,data:Array.from(event.data)}));
  function validate(forward) {
    if (!doc.tracks.includes(track)) throw Error('Insertion track is no longer available.');
    const present=new Set(track.events);
    for (const [event,original] of originalEvents) {
      const change=changedEvents.get(event), state=change ? (forward?change.before:change.after) : original;
      if (!present.has(event) || !!event.deleted!==original.deleted || event.order!==original.order || event.tick!==state.tick || String(event.data)!==String(state.data)) throw Error('Insertion history no longer matches the document.');
    }
    if (track.events.some(event=>!event.deleted && !originalEvents.has(event) && !added.includes(event))) throw Error('Insertion history conflicts with later track events.');
    if (installed && added.some((event,i)=>!!event.deleted!==forward || event.tick!==addedStates[i].tick || event.order!==addedStates[i].order || String(event.data)!==String(addedStates[i].data))) throw Error('Inserted event no longer matches history.');
  }
  return {kind:'sequentialInsert',track,note,rest,apply(forward) {
    validate(forward);
    if (!installed) {
      if (note) { observeInsertedMidiNote(doc,note); added=[note.on,note.off]; doc.notes.push(note); }
      else doc.rests.push(...newRests);
      track.events.push(...added); installed=true;
    }
    for (const item of changes) { const state=forward?item.after:item.before; item.event.tick=state.tick; if (String(item.event.data)!==String(state.data)) item.event.data=state.data.slice(); }
    for (const event of added) event.deleted=!forward;
    track.modified=doc.modified=true;
  }};
}
