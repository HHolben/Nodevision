// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrappedRests.mjs
// This module merges authored and inferred rests into a legacy wrapped score row while keeping note ranks owned by the existing editor. It assigns each rest to one row using its musical onset and leaves the canonical document unchanged.
import { silenceSegments } from './MidiRhythm.mjs';
import { inferredRest } from './MidiInferredRests.mjs';
import { measureBoundary } from './MidiMultiLayout.mjs';

export function wrappedRowItems(doc,track,notes,row,isLast) {
  const first=row.start===0 ? 0 : notes[row.start]?.note.on.tick ?? 0;
  const endTick=Math.max(track.endEvent?.tick || 0,doc.division*4);
  const rounded=measureBoundary(doc,endTick)===endTick ? endTick : measureBoundary(doc,endTick,true);
  const last=isLast ? rounded : notes[row.end]?.note.on.tick ?? rounded;
  const rests=silenceSegments(doc,track,first,last).map(segment=>({tick:segment.tick,rest:segment.rest || inferredRest(doc,track,segment)}));
  const entries=Array.from({length:row.end-row.start},(_,offset)=>{const index=row.start+offset; return {tick:notes[index].note.on.tick,index};});
  return [...entries,...rests].sort((a,b)=>a.tick-b.tick || (a.index===undefined ? 1 : -1));
}
export function wrappedCaretBoundaries(context,rowIndex) {
  const row=context.scoreLayout.systems[rowIndex], events=[];
  for (let index=row.start;index<row.end;index++) {
    const box=context.renderedNoteBoxes[index], note=context.currentNotesData[index]?.note;
    if (box && note) events.push({tick:note.on.tick,end:note.off.tick,left:box.x,right:box.x+box.w});
  }
  for (const item of context.renderedRestHitBoxes || []) if (item.row===rowIndex) events.push({tick:item.rest.tick,end:item.rest.tick+item.rest.ticks,left:item.box.x,right:item.box.x+item.box.w});
  events.sort((a,b)=>a.tick-b.tick || a.left-b.left);
  const groups=[];
  for (const event of events) {
    const previous=groups.at(-1);
    if (previous?.tick===event.tick) { previous.left=Math.min(previous.left,event.left); previous.right=Math.max(previous.right,event.right); previous.end=Math.max(previous.end,event.end); }
    else groups.push({...event});
  }
  if (!groups.length) return [];
  const result=[{tick:groups[0].tick,x:Math.max(78,groups[0].left-10)}];
  for (let i=1;i<groups.length;i++) result.push({tick:groups[i].tick,x:(groups[i-1].right+groups[i].left)/2});
  result.push({tick:groups.at(-1).end,x:groups.at(-1).right+10});
  return result;
}
