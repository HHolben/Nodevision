// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedLayout.mjs
// This file derives measure-aligned, multistaff publication systems from the editor's shared MIDI timeline without changing source events.
import { midiToStaffPosition } from './MidiClefs.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { visibleLyricVerses, LYRIC_ROW_HEIGHT } from './MidiLyricRendering.mjs';
import { createMultiLayout } from './MidiMultiLayout.mjs';
import { createMeasureSystems } from './MidiMeasureSystems.mjs';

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
  const systems = createMeasureSystems(doc, timeline, availableWidth, staves, top);
  return { ...timeline, systems, availableWidth };
}
