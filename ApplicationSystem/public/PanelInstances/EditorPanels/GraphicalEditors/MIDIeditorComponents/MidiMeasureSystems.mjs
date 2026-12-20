// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMeasureSystems.mjs
// This module partitions a shared musical timeline into complete-measure systems and maps canonical ticks to density-aware coordinates. Its layout is presentation-only and does not change score events or track timing.
import { createMeasureBoundary, signatureChanges, MULTI_LEFT } from './MidiMultiLayout.mjs';
import { liveRests } from './MidiRests.mjs';
import { midiKeyChanges, keyAtTick } from './MidiKeySignatures.mjs';

function measureAt(measures, tick) {
  let low = 0, high = measures.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (measures[mid].end <= tick) low = mid + 1; else high = mid;
  }
  return Math.min(low, measures.length - 1);
}

export function createMeasureSystems(doc, timeline, width, staves, height) {
  const boundary = createMeasureBoundary(doc), measures = [], keys = midiKeyChanges(doc), keyTicks = new Set(keys.map(item => item.tick)); let number = 0, keyIndex = 1;
  for (let start = 0; start < timeline.timelineEnd;) {
    const end = Math.min(timeline.timelineEnd, boundary(start, true));
    if (!(end > start)) throw new Error('Invalid measure boundaries in MIDI score.');
    number++;
    while (keyIndex < keys.length && keys[keyIndex].tick <= start) keyIndex++;
    let part = start;
    while (keyIndex < keys.length && keys[keyIndex].tick < end) {
      measures.push({ start: part, end: keys[keyIndex].tick, number, keyChange: part !== start, onsets: new Set() });
      part = keys[keyIndex++].tick;
    }
    measures.push({ start: part, end, number, keyChange: part !== start || keyTicks.has(start) && start > 0, onsets: new Set() }); start = end;
  }
  const included = new Set(staves.map(staff => staff.track));
  for (const note of doc.notes) {
    if (!included.has(note.track) || note.on.deleted || note.off.deleted || note.on.tick >= timeline.timelineEnd) continue;
    measures[measureAt(measures, note.on.tick)].onsets.add(note.on.tick);
  }
  for (const staff of staves) for (const rest of liveRests(doc, staff.track)) {
    if (rest.tick < timeline.timelineEnd) measures[measureAt(measures, rest.tick)].onsets.add(rest.tick);
  }
  const meters=signatureChanges(doc);let meterIndex=0;
  for (const measure of measures) {
    while(meterIndex+1<meters.length && meters[meterIndex+1].tick<=measure.start)meterIndex++;
    const meter=meters[meterIndex],compound=meter.denominator>=8 && meter.numerator>3 && meter.numerator%3===0;
    const group=doc.division*4/meter.denominator*(compound?3:1),groupEnds=new Set();
    if(Number.isSafeInteger(group) && group>0) {
      for(let tick=meter.tick+(Math.floor((measure.start-meter.tick)/group)+1)*group;tick<=measure.end;tick+=group) {
        groupEnds.add(tick);if(tick<measure.end)measure.onsets.add(tick);
      }
    }
    const ticks = [...measure.onsets].filter(tick => tick > measure.start && tick < measure.end).sort((a, b) => a - b);
    measure.points = [{ tick: measure.start, x: 0 }];
    for (const tick of [...ticks, measure.end]) {
      const previous = measure.points.at(-1);
      measure.points.push({ tick, x: previous.x + Math.max((tick - previous.tick) * timeline.pixelsPerTick, 28) + (groupEnds.has(tick) ? 6 : 0) });
    }
    measure.width = measure.points.at(-1).x;
    delete measure.onsets;
  }
  const systems = [];
  for (let first = 0; first < measures.length;) {
    const key = keyAtTick(keys, measures[first].start), left = MULTI_LEFT + Math.max(0, Math.abs(key.sf) - 3) * 11;
    const usable = Math.max(1, width - left - 60);
    let end = first, used = 0;
    while (end < measures.length && (end === first || !measures[end].keyChange && used + measures[end].width <= usable)) used += measures[end++].width;
    const group = measures.slice(first, end); let offset = left;
    for (const measure of group) { measure.x = offset; offset += measure.width; }
    const start = group[0].start, last = group.at(-1).end;
    const interval = (points, value, key) => {
      let low = 0, high = points.length - 2;
      while (low < high) { const mid = (low + high) >>> 1; if (points[mid + 1][key] <= value) low = mid + 1; else high = mid; }
      return [points[low], points[low + 1]];
    };
    const xForTick = tick => {
      const m = group[measureAt(group, tick)], [a, b] = interval(m.points, tick, 'tick');
      return m.x + a.x + (tick - a.tick) * (b.x - a.x) / (b.tick - a.tick);
    };
    const tickForX = x => {
      let low = 0, high = group.length - 1;
      while (low < high) { const mid = (low + high) >>> 1; if (group[mid].x + group[mid].width <= x) low = mid + 1; else high = mid; }
      const m = group[low], local = x - m.x, [a, b] = interval(m.points, local, 'x');
      return a.tick + (local - a.x) * (b.tick - a.tick) / (b.x - a.x);
    };
    systems.push({ start, end: last, key, measures: group, publication: true, width: Math.max(width, offset + 60), height, staves,
      pixelsPerTick: timeline.pixelsPerTick, renderLeft: left, renderRight: offset, xForTick, tickForX });
    if (systems.length > 10000) throw new Error('This score has too many systems to publish.');
    first = end;
  }
  return systems;
}
