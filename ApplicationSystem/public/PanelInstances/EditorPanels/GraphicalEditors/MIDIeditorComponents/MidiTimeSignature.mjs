// Undoable standard MIDI meter changes. Musical event ticks are preserved when measures are repartitioned.
import { createMeasureBoundary, signatureChanges } from './MidiMultiLayout.mjs';

export function prepareTimeSignatureChange(doc, tick, numerator, denominator) {
  if (!doc || doc.format === 2 || doc.division & 0x8000) throw Error('Meter editing requires a shared PPQN timeline.');
  if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isInteger(numerator) || numerator < 1 || numerator > 255 || ![1,2,4,8,16,32,64,128].includes(denominator)) throw Error('Choose a valid time signature.');
  const length=doc.division*4*numerator/denominator;
  if (!Number.isSafeInteger(length) || length < 1) throw Error('This time signature is finer than the MIDI tick resolution.');
  if (createMeasureBoundary(doc)(tick)!==tick) throw Error('Place the caret at a measure boundary to change the time signature.');
  const existing=[];
  for (const track of doc.tracks) for (const event of track.events) if (!event.deleted && event.tick===tick && event.data[0]===255 && event.data[1]===0x58) existing.push({track,event});
  if (existing.length>1) throw Error('Conflicting time signatures at this position must be resolved first.');
  const next=signatureChanges(doc).find(item=>item.tick>tick);
  if (next && (next.tick-tick)%length!==0) throw Error('The next time signature would no longer fall on a measure boundary.');
  const track=existing[0]?.track || doc.tracks[0], old=existing[0]?.event;
  if (!track?.endEvent) throw Error('The MIDI conductor track has no end marker.');
  if (old && (old.data.length!==7 || old.data[2]!==4)) throw Error('The existing time signature has an unsupported format.');
  const data=[255,0x58,4,numerator,Math.log2(denominator),old?.data[5] ?? 24,old?.data[6] ?? 8];
  if (old && String(old.data)===String(data)) return null;
  const event=old || {id:doc.nextId++,tick,order:track.nextOrder++,data:data.slice(),deleted:true};
  const before={data:Array.from(event.data),deleted:!!event.deleted,end:track.endEvent.tick},after={data,deleted:false,end:Math.max(track.endEvent.tick,tick)};
  let installed=Boolean(old);
  return {kind:'timeSignature',track,apply(forward){
    const expected=forward?before:after,target=forward?after:before;
    if (!doc.tracks.includes(track) || track.endEvent.tick!==expected.end || !!event.deleted!==expected.deleted || String(event.data)!==String(expected.data) || (installed && !track.events.includes(event))) throw Error('Time signature history no longer matches the score.');
    if (!forward && target.end<expected.end && track.events.some(item=>item!==event && item!==track.endEvent && !item.deleted && item.tick>target.end)) throw Error('Time signature history conflicts with later events.');
    if (!installed) {track.events.push(event);installed=true;}
    event.data=target.data.slice();event.deleted=target.deleted;track.endEvent.tick=target.end;track.modified=doc.modified=true;
  }};
}
