// Plan explicit rests for the parts of erased notes that contain no surviving sound.
import { RHYTHMS } from './MidiRhythmValues.mjs';
import { liveRests, ticksForRest } from './MidiRests.mjs';
import { createMeasureBoundary } from './MidiMultiLayout.mjs';

function merge(intervals) {
  const result=[];
  for (const [start,end] of intervals.sort((a,b)=>a[0]-b[0])) {
    const last=result.at(-1);if(last && start<=last[1])last[1]=Math.max(last[1],end);else result.push([start,end]);
  }
  return result;
}
function subtract(intervals,blocked) {
  const result=[];
  for(const [start,end] of intervals) {
    let cursor=start;
    for(const [a,b] of blocked){if(b<=cursor)continue;if(a>=end)break;if(a>cursor)result.push([cursor,Math.min(a,end)]);cursor=Math.max(cursor,b);if(cursor>=end)break;}
    if(cursor<end)result.push([cursor,end]);
  }
  return result;
}
function durations(doc,total) {
  const values=RHYTHMS.map(([name])=>({name,ticks:ticksForRest(doc,name)})).filter(item=>Number.isSafeInteger(item.ticks));
  const gcd=(a,b)=>b?gcd(b,a%b):a,unit=values.reduce((a,b)=>gcd(a,b.ticks),total);
  if (!unit || total%unit || total/unit>100000) throw Error('The erased duration cannot be represented as supported rests.');
  const count=total/unit,previous=new Int32Array(count+1).fill(-1);previous[0]=-2;
  for(let i=1;i<=count;i++)for(let j=0;j<values.length;j++){const n=values[j].ticks/unit;if(Number.isInteger(n)&&i>=n&&previous[i-n]!==-1){previous[i]=j;break;}}
  if(previous[count]===-1)throw Error('The erased duration cannot be represented as supported rests.');
  const result=[];for(let i=count;i>0;){const value=values[previous[i]];result.push(value);i-=value.ticks/unit;}
  return result;
}
export function planMidiErase(doc, notes) {
  if (!notes.length) return [];
  const selected=new Set(notes),specs=[],boundary=createMeasureBoundary(doc);
  if(selected.size!==notes.length || notes.some(note=>!doc.noteSet.has(note)||note.on.deleted||note.off.deleted))throw Error('Selected notes are no longer editable.');
  for(const track of new Set(notes.map(note=>note.track))) {
    const removed=merge(notes.filter(note=>note.track===track).map(note=>[note.on.tick,note.off.tick]));
    const blocked=merge([...doc.notes.filter(note=>note.track===track&&!selected.has(note)&&!note.on.deleted&&!note.off.deleted).map(note=>[note.on.tick,note.off.tick]),...liveRests(doc,track).map(rest=>[rest.tick,rest.tick+rest.ticks])]);
    for(const [start,end] of subtract(removed,blocked)) {
      let tick=start;
      while(tick<end){const barEnd=boundary(tick,true),stop=Math.min(end,barEnd);if(!(stop>tick))throw Error('Invalid measure boundary.');
        for(const value of durations(doc,stop-tick)){specs.push({track,tick,duration:value.name,channel:0});tick+=value.ticks;}
      }
    }
  }
  return specs;
}
