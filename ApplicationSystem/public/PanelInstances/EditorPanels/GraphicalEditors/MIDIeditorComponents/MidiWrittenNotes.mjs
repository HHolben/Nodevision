// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenNotes.mjs
// This module derives written segments and same-duration chord groups without modifying the MIDI events they represent.
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
import { RHYTHMS, interpretDuration } from './MidiRhythm.mjs';
export function writtenSegments(doc, note, boundary = createMeasureBoundary(doc)) {
  const result = [], division = doc.division;
  let tick = note.on.tick, limit = note.off.tick, guard = 0;
  while (tick < limit && guard++ < 10000) {
    const end = Math.min(limit, boundary(tick, true));
    if (!(end > tick)) break;
    while (tick < end && guard++ < 10000) {
      const remaining = end - tick;
      const value = RHYTHMS.find(([, beats]) => Number.isInteger(beats * division) && beats * division <= remaining);
      if (!value) { result.push({ note, tick, end, duration: interpretDuration(remaining,division), approximate:true }); tick = end; break; }
      const next = tick + value[1] * division;
      result.push({ note, tick, end:next, duration:value[0], approximate:false }); tick = next;
    }
  }
  return result.map((segment,index) => ({ ...segment, tieBefore:index > 0, tieAfter:index < result.length - 1 }));
}
export function writtenGroups(doc, notes) {
  const groups = new Map(), boundary = createMeasureBoundary(doc);
  for (const note of notes) for (const segment of writtenSegments(doc,note,boundary)) {
    const key = `${segment.tick}:${segment.end}:${segment.duration}`;
    if (!groups.has(key)) groups.set(key,[]);
    let group = groups.get(key).find(items => !items.some(item => item.note.on.data[1] === note.on.data[1]));
    if (!group) groups.get(key).push(group=[]);
    group.push(segment);
  }
  return [...groups.values()].flat().sort((a,b) => a[0].tick - b[0].tick);
}
