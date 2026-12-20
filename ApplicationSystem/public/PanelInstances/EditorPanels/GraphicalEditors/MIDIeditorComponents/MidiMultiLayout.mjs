// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiLayout.mjs
// This module computes a common tick-to-horizontal-position mapping and vertical staff geometry for visible MIDI tracks. It retains canonical track identities and leaves timing, notes, channels, and mixer state unchanged.
import { lyricPixelsPerTick, visibleLyricVerses, LYRIC_ROW_HEIGHT } from './MidiLyricRendering.mjs';
import { resolvedClef, midiToStaffPosition } from './MidiClefs.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { mixerTrackInfo } from './MidiMixerTracks.mjs';
import { liveRests } from './MidiRests.mjs';
import { midiKeyChanges } from './MidiKeySignatures.mjs';
export const MULTI_STAFF_GAP = 180;
export const MULTI_LEFT = 115;
export const MULTI_TOP = 35;

// Continuous presentation retains one shared axis while giving each notated beat group space.
function groupedAxis(doc, left, pixelsPerTick) {
  const segments=signatureChanges(doc).map(change=>{
    const compound=change.denominator>=8 && change.numerator>3 && change.numerator%3===0;
    const group=doc.division*4/change.denominator*(compound?3:1);
    return {...change,slope:pixelsPerTick+6/group,x:0};
  });
  for(let i=1;i<segments.length;i++)segments[i].x=segments[i-1].x+(segments[i].tick-segments[i-1].tick)*segments[i-1].slope;
  return {
    xForTick(tick){tick=Math.max(0,tick);let i=0;while(i+1<segments.length&&segments[i+1].tick<=tick)i++;const s=segments[i];return left+s.x+(tick-s.tick)*s.slope;},
    tickForX(x){x=Math.max(0,x-left);let i=0;while(i+1<segments.length&&segments[i+1].x<=x)i++;const s=segments[i];return s.tick+(x-s.x)/s.slope;},
  };
}

// Empty tracks with channel events are compositional; metadata-only tracks remain hidden unless active.
export function musicalTracks(doc, visibility, active) {
  return doc.tracks.filter(track => visibility.isVisible(track) &&
    (track === active || doc.noteOrder.count(track) || liveRests(doc,track).length || track.events.some(event => !event.deleted && (event.data[0] >= 0x80 && event.data[0] < 0xf0 || event.data[0] === 255 && event.data[1] === 5))));
}
export function createMultiLayout(doc, visibility, active, width, hiddenLyrics = null, extraMeasure = false) {
  const tracks = musicalTracks(doc, visibility, active), division = doc.division;
  let lastTick = 0;
  for (const track of tracks) {
    const count = doc.noteOrder.count(track), last = count ? doc.noteOrder.range(track, count - 1, 1)[0] : null;
    lastTick = Math.max(lastTick, track.endEvent?.tick ?? 0, last?.on.tick ?? 0, last?.off.tick ?? 0);
  }
  const ticksPerQuarter = division, pixelsPerTick = lyricPixelsPerTick(tracks,division,hiddenLyrics);
  const left = MULTI_LEFT + Math.max(0, Math.abs(midiKeyChanges(doc)[0].sf) - 3) * 11;
  const measureStart = measureBoundary(doc, lastTick);
  let timelineEnd = Math.max(lastTick === measureStart ? lastTick : measureBoundary(doc, lastTick, true), ticksPerQuarter * 4);
  if (extraMeasure) {
    if (measureBoundary(doc,timelineEnd)<timelineEnd) timelineEnd=measureBoundary(doc,timelineEnd,true);
    timelineEnd=measureBoundary(doc,timelineEnd,true);
  }
  const axis=groupedAxis(doc,left,pixelsPerTick),right = Math.max(width - 25, axis.xForTick(timelineEnd) + 60);
  let top=0;
  const staves = tracks.map((track, index) => {
    const clef=resolvedClef(track), verses=visibleLyricVerses(track, hiddenLyrics), hasLyrics=verses.length > 0 && (lyricsForTrack(track).length > 0 || verses.length > 1);
    const notes=hasLyrics ? doc.noteOrder.range(track,0,doc.noteOrder.count(track)) : [];
    let lowest=0; for (const note of notes) lowest=Math.min(lowest,midiToStaffPosition(clef,note.on.data[1]));
    const lyricOffset=Math.max(45,-lowest*5+25), height=hasLyrics ? Math.max(MULTI_STAFF_GAP,115+lyricOffset+25+(verses.length-1)*LYRIC_ROW_HEIGHT) : MULTI_STAFF_GAP;
    const staff={track,clef,label:mixerTrackInfo(doc,track).name || `Track ${track.index+1}`,top,index,height,lyricOffset};top+=height;return staff;
  });
  return { staves, pixelsPerTick, left, width: right + 25, height: Math.max(140,top), lastTick, timelineEnd,
    xForTick: axis.xForTick, tickForX: axis.tickForX };
}
export function staffAtY(layout, y) {
  return layout.staves.find(staff => y >= staff.top && y < staff.top + (staff.height || MULTI_STAFF_GAP)) || null;
}

// Time-signature changes start a new measure at their own tick; tempo does not alter the musical axis.
export function signatureChanges(doc) {
  const changes = [{ tick: 0, numerator: 4, denominator: 4 }];
  for (const track of doc.tracks) for (const event of track.events) {
    const d = event.data;
    if (event.deleted || d[0] !== 255 || d[1] !== 0x58) continue;
    let index = 2, length = 0, byte, count = 0;
    do { if (index >= d.length || ++count > 4) break; byte = d[index++]; length = length * 128 + (byte & 127); } while (byte & 128);
    if (length < 2 || index + length !== d.length || !d[index] || d[index + 1] > 7) continue;
    changes.push({ tick: event.tick, numerator: d[index], denominator: 2 ** d[index + 1] });
  }
  changes.sort((a, b) => a.tick - b.tick);
  return changes.filter((item, i) => i === changes.length - 1 || changes[i + 1].tick !== item.tick);
}
export function createMeasureBoundary(doc) {
  const changes = signatureChanges(doc);
  return (tick, end = false) => {
    let index = 0;
    while (index + 1 < changes.length && changes[index + 1].tick <= tick) index++;
    const current = changes[index], length = doc.division * 4 * current.numerator / current.denominator;
    const start = current.tick + Math.floor((Math.max(current.tick, tick) - current.tick) / length) * length;
    return end ? Math.min(start + length, changes[index + 1]?.tick ?? Infinity) : start;
  };
}
export function measureBoundary(doc, tick, end = false) { return createMeasureBoundary(doc)(tick, end); }
// Meter changes begin a measure, including when they interrupt a previous bar.
export function measureTickForNumber(doc, number) {
  if (!Number.isSafeInteger(number) || number < 1) return null;
  const changes = signatureChanges(doc); let remaining = number - 1;
  for (let i = 0; i < changes.length; i++) {
    const current = changes[i], length = doc.division * 4 * current.numerator / current.denominator;
    const count = changes[i + 1] ? Math.ceil((changes[i + 1].tick - current.tick) / length) : Infinity;
    if (remaining < count) return current.tick + remaining * length;
    remaining -= count;
  }
  return null;
}
export function measureMarks(doc, lastTick, firstTick = 0) {
  const unique = signatureChanges(doc), marks = []; let preceding = 0;
  for (let i = 0; i < unique.length; i++) {
    const current = unique[i], end = Math.min(lastTick, unique[i + 1]?.tick ?? lastTick);
    if (current.tick > lastTick) break;
    const length = doc.division * 4 * current.numerator / current.denominator;
    if (!(length > 0)) continue;
    const first = Math.max(1, Math.ceil((firstTick - current.tick) / length));
    const count = Math.max(0, Math.ceil((end - current.tick) / length) - first);
    if (marks.length + count > 10000) throw new Error('This score has too many measure lines to render at once.');
    if (current.tick >= firstTick) marks.push({ tick: current.tick, signature: `${current.numerator}/${current.denominator}`, number: preceding + 1 });
    for (let index = first, tick = current.tick + first * length; tick < end; index++, tick += length) marks.push({ tick, signature: null, number: preceding + index + 1 });
    if (unique[i + 1]) preceding += Math.ceil((unique[i + 1].tick - current.tick) / length);
  }
  return marks;
}
