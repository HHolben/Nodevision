// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythm.mjs
// This module interprets MIDI durations for display and derives single-voice silence without changing musical events.
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
import { RHYTHMS } from './MidiRhythmValues.mjs';
import { liveRests } from './MidiRests.mjs';
export { RHYTHMS } from './MidiRhythmValues.mjs';
export function interpretDuration(ticks, division) {
  const beats = ticks / division;
  return RHYTHMS.reduce((best, candidate) => Math.abs(candidate[1] - beats) < Math.abs(best[1] - beats) ? candidate : best)[0];
}
export function silenceSegments(doc, track, first, last) {
  const authored = liveRests(doc, track, {includeSuppressed:true});
  const result = authored.filter(rest => !rest.suppressed && rest.tick >= first && rest.tick < last).map(rest => ({ tick:rest.tick, duration:rest.duration, rest }));
  const division = doc.division, boundary = createMeasureBoundary(doc);
  let measure = boundary(first), guard = 0, position = 0, active = [];
  const source = doc.noteIndex?.queryTrack?.(track, measure, last) || doc.notes;
  const candidates = source.filter(n => n.track === track && !n.on.deleted && !n.off.deleted).map(n => ({start:n.on.tick,end:n.off.tick}));
  for (const rest of authored) candidates.push({start:rest.tick,end:rest.tick+rest.ticks});
  const intervals = candidates.filter(item => item.start < last && item.end > measure).sort((a,b) => a.start - b.start);
  while (measure < last && guard++ < 10000) {
    const end = boundary(measure, true);
    if (!(end > measure)) break;
    active = active.filter(note => note.end > measure);
    while (position < intervals.length && intervals[position].start < end) active.push(intervals[position++]);
    const notes = active;
    if (!notes.length) result.push({ tick: measure, displayTick: (measure + end) / 2, duration: 'w', wholeMeasure: true });
    else {
      let cursor = measure;
      for (const note of notes) {
        if (note.start > cursor) addGap(result, cursor, Math.min(note.start,end), division);
        cursor = Math.max(cursor, Math.min(end,note.end));
      }
      if (cursor < end) addGap(result, cursor, end, division);
    }
    measure = end;
  }
  if (measure < last) throw new Error('This score interval has too many measures to render at once.');
  return result.filter(item => (item.displayTick ?? item.tick) >= first && (item.displayTick ?? item.tick) < last).sort((a,b) => a.tick-b.tick);
}
function addGap(result, start, end, division) {
  let tick = start;
  while (tick < end) {
    const value = RHYTHMS.find(([, beats]) => Number.isInteger(beats * division) && beats * division <= end - tick);
    if (!value) break;
    result.push({ tick, duration: value[0] }); tick += value[1] * division;
  }
}
