// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyricRendering.mjs
// This module lays out independently timed lyric verses on the shared score axis and draws their text below the owning staff. Publication and editor views use the same row and visibility rules.
import { melismasForTrack } from './MidiMelisma.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { versesForTrack } from './MidiVerses.mjs';
export const LYRIC_ROW_HEIGHT = 20;
export function visibleLyricVerses(track, hidden) {
  if (hidden?.has(track)) return [];
  const verses = versesForTrack(track), selected = hidden?.versesFor?.(track);
  return verses.filter(verse => selected === null || selected === undefined ? verse.visible : selected.has(verse.id));
}
export function lyricPixelsPerTick(tracks, division, hidden) {
  let spacing = 96 / division;
  for (const track of tracks) for (const verse of visibleLyricVerses(track, hidden)) {
    const lyrics = lyricsForTrack(track).filter(lyric => lyric.verseId === verse.id);
    for (let i = 1; i < lyrics.length; i++) {
      const gap = lyrics[i].tick - lyrics[i - 1].tick; if (gap <= 0) continue;
      const width = (Math.min(240, lyrics[i - 1].text.length * 7) + Math.min(240, lyrics[i].text.length * 7)) / 2 + 10;
      spacing = Math.max(spacing, Math.min(288 / division, width / gap));
    }
  }
  return spacing;
}
export function lyricPositions(track, layout) {
  if (layout.publication) return lyricsForTrack(track).filter(lyric => lyric.tick >= layout.start && lyric.tick < layout.end).map(lyric => ({ ...lyric, x: layout.xForTick(lyric.tick) }));
  const first = layout.tickForX(layout.renderLeft) - 120 / layout.pixelsPerTick, last = layout.tickForX(layout.renderRight) + 120 / layout.pixelsPerTick;
  return lyricsForTrack(track).filter(lyric => lyric.tick >= first && lyric.tick <= last).map(lyric => ({ ...lyric, x: layout.xForTick(lyric.tick) }));
}
export function renderLyrics(ctx, track, layout, baseline = 130, hidden = null) {
  ctx.setFont('Arial', 14);
  const verses = visibleLyricVerses(track, hidden), positions = lyricPositions(track, layout), lyrics = lyricsForTrack(track), extensions = melismasForTrack(track);
  for (const [row, verse] of verses.entries()) {
    if (versesForTrack(track).length > 1) ctx.fillText(`${versesForTrack(track).findIndex(item => item.id === verse.id) + 1}.`, 12, baseline + row * LYRIC_ROW_HEIGHT);
    for (const lyric of positions.filter(item => item.verseId === verse.id)) {
      const width = typeof ctx.measureText === 'function' ? ctx.measureText(lyric.text)?.width || 0 : 0;
      const group = typeof ctx.openGroup === 'function' && typeof ctx.closeGroup === 'function' ? ctx.openGroup('midi-lyric') : null;
      group?.setAttribute('data-midi-lyric-id', String(lyric.id));
      group?.setAttribute('data-midi-lyric-track', String(track.index));
      group?.setAttribute('data-midi-lyric-tick', String(lyric.tick));
      group?.setAttribute('data-midi-lyric-verse', verse.id);
      ctx.fillText(lyric.text, lyric.x - width / 2, baseline + row * LYRIC_ROW_HEIGHT);
      if (group) ctx.closeGroup();
    }
    const first = layout.publication ? layout.start : layout.tickForX(layout.renderLeft);
    const last = layout.publication ? layout.end : layout.tickForX(layout.renderRight);
    for (const lyric of lyrics.filter(item => item.verseId === verse.id)) {
      const extension = extensions.get(lyric.event);
      if (!extension || extension.end <= first || lyric.tick >= last) continue;
      const width = typeof ctx.measureText === 'function' ? ctx.measureText(lyric.text)?.width || 0 : 0;
      const start = Math.max(layout.renderLeft, layout.xForTick(Math.max(first, lyric.tick)) + (lyric.tick >= first ? width / 2 + 6 : 0));
      const end = Math.min(layout.renderRight, layout.xForTick(Math.min(last, extension.end)));
      if (end > start) { const y = baseline + row * LYRIC_ROW_HEIGHT + 3; ctx.beginPath(); ctx.moveTo(start, y); ctx.lineTo(end, y); ctx.stroke(); }
    }
  }
}
