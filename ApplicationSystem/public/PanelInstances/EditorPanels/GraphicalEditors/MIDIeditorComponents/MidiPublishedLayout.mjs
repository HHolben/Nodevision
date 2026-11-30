// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.mjs
// This file derives measure-aligned, multistaff publication systems from the editor's shared MIDI timeline without changing source events.
import { midiToStaffPosition } from './MidiClefs.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { visibleLyricVerses, LYRIC_ROW_HEIGHT } from './MidiLyricRendering.mjs';
import { createMeasureBoundary, createMultiLayout, MULTI_LEFT } from './MidiMultiLayout.mjs';

// A system always owns whole measures; an unusually wide measure may overflow.
export function createPublishedLayout(doc, visibility, width, hiddenLyrics = null) {
  const availableWidth = Math.max(1, Number(width) || 1);
  const timeline = createMultiLayout(doc, visibility, null, availableWidth, hiddenLyrics);
  if (!timeline.staves.length) return { ...timeline, systems: [] };
  // Interactive staves reserve a fixed 180px for selection and dragging. Publication
  // needs only the actual ledger and lyric extents, with a small safety margin.
  let top = 0;
  const staves = timeline.staves.map(staff => {
    const notes = doc.noteOrder.range(staff.track, 0, doc.noteOrder.count(staff.track));
    const lowest = notes.reduce((value, note) => Math.min(value, midiToStaffPosition(staff.clef, note.on.data[1])), 0);
    const verses = visibleLyricVerses(staff.track, hiddenLyrics);
    const hasLyrics = verses.length && (lyricsForTrack(staff.track).length || verses.length > 1);
    const noteHeight = Math.max(140, 135 - lowest * 5);
    const lyricHeight = hasLyrics ? 115 + staff.lyricOffset + (verses.length - 1) * LYRIC_ROW_HEIGHT + 22 : 0;
    const height = Math.max(noteHeight, lyricHeight);
    const result = { ...staff, top, height }; top += height; return result;
  });
  const boundary = createMeasureBoundary(doc), systems = [];
  const usable = Math.max(1, availableWidth - MULTI_LEFT - 60);
  let start = 0;
  while (start < timeline.timelineEnd) {
    let end = start;
    while (end < timeline.timelineEnd) {
      const next = Math.min(timeline.timelineEnd, boundary(end, true));
      if (!(next > end)) throw new Error('Invalid measure boundaries in MIDI score.');
      if (end > start && (next - start) * timeline.pixelsPerTick > usable) break;
      end = next;
    }
    const systemWidth = Math.max(availableWidth, MULTI_LEFT + (end - start) * timeline.pixelsPerTick + 60);
    const systemStart = start;
    const system = { start, end, publication: true, width: systemWidth, height: top, staves,
      pixelsPerTick: timeline.pixelsPerTick, renderLeft: MULTI_LEFT, renderRight: MULTI_LEFT + (end - start) * timeline.pixelsPerTick,
      xForTick: tick => MULTI_LEFT + (tick - systemStart) * timeline.pixelsPerTick,
      tickForX: x => systemStart + (x - MULTI_LEFT) / timeline.pixelsPerTick };
    systems.push(system);
    if (systems.length > 10000) throw new Error('This score has too many systems to publish.');
    start = end;
  }
  return { ...timeline, systems, availableWidth };
}
