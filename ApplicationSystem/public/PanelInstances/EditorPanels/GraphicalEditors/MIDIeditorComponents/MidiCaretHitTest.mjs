// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCaretHitTest.mjs
// This module maps empty timeline space to actual adjacent musical boundaries while retaining grid positioning in longer gaps. Simultaneous notes are treated as a single onset so chord members cannot be split by a caret.
import { liveRests } from './MidiRests.mjs';

export function caretTickForX(doc, track, layout, x, quantum) {
  const approximate=Math.max(0,layout.tickForX(x));
  const first=Math.max(0,approximate-doc.division*4), last=approximate+doc.division*4;
  const source=doc.noteIndex?.queryTrack?.(track,first-0.001,last) || doc.notes;
  const items=source.filter(note=>note.track===track && !note.on.deleted && !note.off.deleted && note.on.tick<last && note.off.tick>=first).map(note=>({tick:note.on.tick,end:note.off.tick}));
  for (const rest of liveRests(doc,track)) if (!rest.suppressed && rest.tick<last && rest.tick+rest.ticks>=first) items.push({tick:rest.tick,end:rest.tick+rest.ticks});
  items.sort((a,b)=>a.tick-b.tick || a.end-b.end);
  const groups=[];
  for (const item of items) { const previous=groups.at(-1); if (previous?.tick===item.tick) previous.end=Math.max(previous.end,item.end); else groups.push({...item}); }
  const exact=groups.find(item=>Math.abs(x-layout.xForTick(item.tick))<=6);
  if (exact) return exact.tick;
  for (let i=1;i<groups.length;i++) {
    const left=groups[i-1], right=groups[i];
    if (left.end!==right.tick) continue;
    const leftX=layout.xForTick(left.tick), rightX=layout.xForTick(right.tick);
    if (x>leftX+8 && x<rightX-4) return right.tick;
  }
  return Math.max(0,Math.round(approximate/quantum)*quantum);
}
