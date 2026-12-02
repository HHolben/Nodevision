// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInferredRests.mjs
// This module gives derived silence segments stable transient identities for the existing selection system. It resolves each identity against the current document and never creates metadata until an edit is committed.
import { silenceSegments } from './MidiRhythm.mjs';
import { ticksForRest } from './MidiRests.mjs';
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
const trackIds=new WeakMap(); let nextTrackId=0;
function trackId(track) { if (!trackIds.has(track)) trackIds.set(track,nextTrackId++); return trackIds.get(track); }

export function inferredRest(doc,track,segment) {
  const ticks=segment.wholeMeasure ? createMeasureBoundary(doc)(segment.tick,true)-segment.tick : ticksForRest(doc,segment.duration);
  return {id:`inferred:${trackId(track)}:${segment.tick}:${segment.duration}`,track,tick:segment.tick,duration:segment.duration,ticks,channel:0,inferred:true,deleted:false};
}
export function resolveRest(doc,id) {
  const authored=doc?.rests?.find(rest=>rest.id===id && !rest.deleted && !rest.suppressed);
  if (authored) return authored;
  const match=/^inferred:(\d+):(\d+):(wd|w|hd|h|qd|q|8d|8|16d|16)$/.exec(String(id));
  if (!match || !doc) return null;
  const track=doc.tracks.find(item=>trackIds.get(item)===Number(match[1])); if (!track) return null;
  const tick=Number(match[2]), boundary=createMeasureBoundary(doc);
  const segment=silenceSegments(doc,track,boundary(tick),boundary(tick,true)).find(item=>!item.rest && item.tick===tick && item.duration===match[3]);
  return segment ? inferredRest(doc,track,segment) : null;
}
export function orderedMusicalEvents(doc,track) {
  const end=Math.max(track.endEvent?.tick || 0,doc.division*4);
  const notes=doc.notes.filter(note=>note.track===track && !note.on.deleted && !note.off.deleted).map(note=>({id:note.id,tick:note.on.tick,end:note.off.tick,note}));
  const rests=silenceSegments(doc,track,0,end).map(segment=>segment.rest || inferredRest(doc,track,segment)).map(rest=>({id:rest.id,tick:rest.tick,end:rest.tick+rest.ticks,rest}));
  return [...notes,...rests].sort((a,b)=>a.tick-b.tick || String(a.id).localeCompare(String(b.id)));
}
