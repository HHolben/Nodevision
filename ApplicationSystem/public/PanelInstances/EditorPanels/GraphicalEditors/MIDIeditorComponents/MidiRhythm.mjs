// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythm.mjs
// This module interprets MIDI durations for display and derives single-voice silence without changing musical events.
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
export const RHYTHMS = [['wd',6],['w',4],['hd',3],['h',2],['qd',1.5],['q',1],['8d',0.75],['8',0.5],['16d',0.375],['16',0.25]];
export function interpretDuration(ticks, division) {
  const beats = ticks / division;
  return RHYTHMS.reduce((best, candidate) => Math.abs(candidate[1] - beats) < Math.abs(best[1] - beats) ? candidate : best)[0];
}
export function silenceSegments(doc, track, first, last) {
  const result = [], division = doc.division, boundary = createMeasureBoundary(doc);
  let measure = boundary(first), guard = 0, position = 0, active = [];
  const candidates = doc.notes.filter(n => n.track === track && !n.on.deleted && !n.off.deleted && n.on.tick < last && n.off.tick > measure).sort((a,b) => a.on.tick - b.on.tick);
  while (measure < last && guard++ < 10000) {
    const end = boundary(measure, true);
    if (!(end > measure)) break;
    active = active.filter(note => note.off.tick > measure);
    while (position < candidates.length && candidates[position].on.tick < end) active.push(candidates[position++]);
    const notes = active;
    if (!notes.length) result.push({ tick: measure, displayTick: (measure + end) / 2, duration: 'w', wholeMeasure: true });
    else {
      let cursor = measure;
      for (const note of notes) {
        if (note.on.tick > cursor) addGap(result, cursor, Math.min(note.on.tick,end), division);
        cursor = Math.max(cursor, Math.min(end,note.off.tick));
      }
      if (cursor < end) addGap(result, cursor, end, division);
    }
    measure = end;
  }
  return result.filter(item => (item.displayTick ?? item.tick) >= first && (item.displayTick ?? item.tick) < last);
}
function addGap(result, start, end, division) {
  let tick = start;
  while (tick < end) {
    const value = RHYTHMS.find(([, beats]) => Number.isInteger(beats * division) && beats * division <= end - tick);
    if (!value) break;
    result.push({ tick, duration: value[0] }); tick += value[1] * division;
  }
}
