// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenNotes.mjs
// This module derives written segments and same-duration chord groups without modifying the MIDI events they represent.
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
import { NOTATION_RHYTHMS } from './MidiRhythmValues.mjs';
import { midiTupletForTicks } from './MidiTuplet.mjs';
export function writtenSegments(doc, note, boundary = createMeasureBoundary(doc), range = null) {
  const result = [], division = doc.division;
  let tick = range ? Math.max(note.on.tick, boundary(Math.max(note.on.tick, range.start))) : note.on.tick;
  const limit = note.off.tick, rangeEnd = range?.end ?? Infinity; let guard = 0;
  while (tick < limit && tick < rangeEnd && guard++ < 10000) {
    const end = Math.min(limit, boundary(tick, true));
    if (!(end > tick)) break;
    while (tick < end && guard++ < 10000) {
      const remaining = end - tick;
      const value = NOTATION_RHYTHMS.find(([, beats]) => Number.isInteger(beats * division) && beats * division <= remaining);
      if (!value) { const tuplet=midiTupletForTicks(division,remaining);result.push({ note, tick, end, duration:tuplet.duration,tuplet, approximate:false }); tick = end; break; }
      const next = tick + value[1] * division;
      result.push({ note, tick, end:next, duration:value[0], approximate:false }); tick = next;
    }
  }
  if (tick < limit && tick < rangeEnd) throw new Error('A sustained note requires too many notation segments to render.');
  return result.map(segment => ({ ...segment, tieBefore:segment.tick > note.on.tick, tieAfter:segment.end < limit }));
}
export function writtenGroups(doc, notes, range = null) {
  const groups = new Map(), boundary = createMeasureBoundary(doc);
  for (const note of notes) for (const segment of writtenSegments(doc,note,boundary,range)) {
    const key = `${segment.tick}:${segment.end}:${segment.duration}`;
    if (!groups.has(key)) groups.set(key,[]);
    let group = groups.get(key).find(items => !items.some(item => item.note.on.data[1] === note.on.data[1]));
    if (!group) groups.get(key).push(group=[]);
    group.push(segment);
  }
  return [...groups.values()].flat().sort((a,b) => a[0].tick - b[0].tick);
}
