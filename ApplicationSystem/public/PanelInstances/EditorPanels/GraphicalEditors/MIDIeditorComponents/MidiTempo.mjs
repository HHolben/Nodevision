// Standard MIDI tempo metadata and meter-aware input timing.
import { RHYTHMS, NOTATION_RHYTHMS } from './MidiRhythmValues.mjs';
import { createMeasureBoundary } from './MidiMultiLayout.mjs';

const timingCache=new WeakMap();
export function midiTimingAt(doc, tick=0, revision=undefined) {
  if (!doc || doc.format===2 || !doc.division || doc.division&0x8000) return {tempo:null,meter:null,reason:'Timed input requires a shared PPQN timeline.'};
  let cached=revision===undefined ? null : timingCache.get(doc);
  if(!cached || cached.revision!==revision) {
    const events=doc.tracks.flatMap(track=>track.events.filter(e=>!e.deleted && e.data[0]===255 && (e.data[1]===81 || e.data[1]===88)).map(event=>({event,track:track.index}))).sort((a,b)=>a.event.tick-b.event.tick || a.track-b.track || a.event.order-b.event.order);
    cached={revision,events};if(revision!==undefined)timingCache.set(doc,cached);
  }
  let tempo=null,meter=null;
  for (const {event} of cached.events) {
    if(event.tick>tick)break;
    const d=event.data;
    if(d[0]===255 && d[1]===81 && d[2]===3 && d.length===6) {const us=d[3]*65536+d[4]*256+d[5];if(us)tempo=60000000/us;}
    if(d[0]===255 && d[1]===88 && d[2]===4 && d.length===7 && d[3]>0 && d[4]<=7 && Number.isSafeInteger(doc.division*4*d[3]/(2**d[4])))meter={numerator:d[3],denominator:2**d[4]};
  }
  const missing=[!tempo && 'tempo',!meter && 'time signature'].filter(Boolean);
  return {tempo,meter,reason:missing.length?`Set an explicit ${missing.join(' and ')} at or before the caret to use timed input.`:''};
}
export function beatQuarterUnits(meter) {
  const {numerator=4,denominator=4}=meter || {};
  return 4/denominator*(denominator>=8 && numerator>3 && numerator%3===0 ? 3 : 1);
}
export function beatUnitLabel(meter) {
  if (!meter) return 'quarter beat (4/4 fallback)';
  const compound=meter.denominator>=8 && meter.numerator>3 && meter.numerator%3===0;
  const base=compound ? meter.denominator/2 : meter.denominator;
  const name={1:'whole',2:'half',4:'quarter',8:'eighth',16:'sixteenth',32:'32nd',64:'64th',128:'128th'}[base] || `1/${base}`;
  return `${compound?'dotted ':''}${name} beat${compound?' (compound meter)':''}`;
}
export function customDurationTicks(value,doc,meter) {
  if(typeof value==='string' && !value.trim())throw Error('Enter a positive custom duration.');
  const beats=Number(value);if(!Number.isFinite(beats)||beats<=0||!doc?.division||doc.division&0x8000)throw Error('Enter a positive custom duration on a PPQN score.');
  const ticks=Math.round(beats*beatQuarterUnits(meter)*doc.division);
  if(!Number.isSafeInteger(ticks)||ticks<1||ticks>0x0fffffff)throw Error('Custom duration is outside the MIDI tick range.');
  return ticks;
}
// Equal distances choose the longer duration; a long hold clamps to the largest candidate.
export function quantizeHeldDuration(milliseconds,bpm,division) {
  if(!Number.isFinite(milliseconds)||milliseconds<0||!Number.isFinite(bpm)||bpm<=0||!Number.isInteger(division)||division<=0||division&0x8000)throw Error('Timed input requires a valid tempo and PPQN resolution.');
  const beats=milliseconds*bpm/60000, values=RHYTHMS.filter(([,value])=>Number.isSafeInteger(value*division));
  if(!values.length)throw Error('No supported durations fit the score resolution.');
  return values.reduce((best,item)=>Math.abs(item[1]-beats)<Math.abs(best[1]-beats)?item:best)[0];
}
export function splitCustomDuration(ticks,division,doc=null,start=0) {
  if(!Number.isSafeInteger(ticks)||ticks<1)throw Error('Invalid custom duration.');
  const out=[];let remaining=ticks,position=start;const boundary=doc?createMeasureBoundary(doc):null;
  while(remaining>0 && out.length<10000) {
    const available=boundary?Math.min(remaining,boundary(position,true)-position):remaining;
    const item=NOTATION_RHYTHMS.find(([,beats])=>Number.isSafeInteger(beats*division) && beats*division<=available);
    if(!item){out.push(`t${available}`);remaining-=available;position+=available;continue;}
    out.push(item[0]);remaining-=item[1]*division;position+=item[1]*division;
  }
  if(remaining)throw Error('Custom duration requires too many notation symbols.');
  return out;
}
export function prepareTempoChange(doc,tick,bpm) {
  if(!doc || doc.format===2 || !doc.division || doc.division&0x8000 || !Number.isSafeInteger(tick) || tick<0 || !Number.isFinite(bpm) || bpm<=0)throw Error('Choose a positive tempo on a shared PPQN timeline.');
  const us=Math.round(60000000/bpm);if(us<1 || us>0xffffff)throw Error('Tempo is outside the MIDI Set Tempo range.');
  const existing=[];for(const track of doc.tracks)for(const event of track.events)if(!event.deleted && event.tick===tick && event.data[0]===255 && event.data[1]===81)existing.push({track,event});
  if(existing.length>1)throw Error('Resolve conflicting tempo events at this position first.');
  const track=existing[0]?.track || doc.tracks[0],old=existing[0]?.event;
  if(!track?.endEvent || old && (old.data[2]!==3 || old.data.length!==6))throw Error('The existing tempo event cannot be safely edited.');
  const data=[255,81,3,(us>>16)&255,(us>>8)&255,us&255];if(old && String(old.data)===String(data))return null;
  const event=old || {id:doc.nextId++,tick,order:track.nextOrder++,data:data.slice(),deleted:true};
  const before={data:Array.from(event.data),deleted:!!event.deleted,end:track.endEvent.tick},after={data,deleted:false,end:Math.max(track.endEvent.tick,tick)};let installed=!!old;
  return {kind:'tempo',track,apply(forward){const expected=forward?before:after,target=forward?after:before;
    if(!doc.tracks.includes(track)||track.endEvent.tick!==expected.end||!!event.deleted!==expected.deleted||String(event.data)!==String(expected.data)||installed&&!track.events.includes(event))throw Error('Tempo history no longer matches the score.');
    if(!forward&&target.end<expected.end&&track.events.some(item=>item!==event&&item!==track.endEvent&&!item.deleted&&item.tick>target.end))throw Error('Tempo history conflicts with later events.');
    if(!installed){track.events.push(event);installed=true;}event.data=target.data.slice();event.deleted=target.deleted;track.endEvent.tick=target.end;track.modified=doc.modified=true;
  }};
}
