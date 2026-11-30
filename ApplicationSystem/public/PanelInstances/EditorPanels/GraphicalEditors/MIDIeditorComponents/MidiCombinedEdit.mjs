// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCombinedEdit.mjs
// This module prepares reversible lyric and metadata changes for explicit note editing at complete, exact track onsets.
import { lyricVerseAssociations } from './MidiVerses.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';

export function prepareCombinedLyrics(doc, changes, mode, activeVerse = () => '1') {
  if (!mode || mode === 'notes') return null;
  const selected = new Map(changes.map(change => [change.note, change]));
  const records = [], tracks = new Set(changes.map(change => change.note.track));
  for (const track of tracks) {
    const associations = lyricVerseAssociations(track), extensions = melismasForTrack(track);
    for (const [lyric, association] of associations) {
      if (mode === 'active' && association.id !== activeVerse(track)) continue;
      const onset = doc.notes.filter(note => note.track === track && !note.on.deleted && !note.off.deleted && note.on.tick === lyric.tick);
      if (!onset.length || onset.some(note => !selected.has(note))) continue;
      const edits = onset.map(note => selected.get(note));
      const deleting = edits.every(change => change.delete);
      const offsets = edits.map(change => change.delete ? null : (change.tick ?? change.note.on.tick) - change.note.on.tick);
      if (!deleting && (offsets.some(offset => offset === null) || new Set(offsets).size !== 1)) throw Error('Move all notes at a lyric onset together, or use notes-only editing.');
      const delta = deleting ? 0 : offsets[0];
      if (!deleting && !delta) continue;
      const extension = extensions.get(lyric), end = extension ? extension.end + delta : null;
      if (!deleting && (lyric.tick + delta < 0 || lyric.tick + delta > track.endEvent.tick || (extension && (end <= lyric.tick + delta || end > track.endEvent.tick)))) throw Error('Lyric or extension would be outside the track.');
      for (const event of [association.marker, lyric, extension?.marker].filter(Boolean)) {
        records.push({ track, event, before: { tick:event.tick, deleted:!!event.deleted, data:event.data.slice() }, after: { tick:event.tick + delta, deleted:deleting, data:event === extension?.marker && !deleting ? melismaMarkerData(end) : event.data.slice() } });
      }
    }
  }
  if (!records.length) return null;
  // Adjacency carries verse and extension identity. Reject a move that interleaves another event.
  for (const track of tracks) {
    const affected = records.filter(record => record.track === track), byEvent = new Map(affected.map(record => [record.event, record.after]));
    for (const change of changes.filter(change => change.note.track === track)) {
      const note = change.note, delta = (change.tick ?? note.on.tick) - note.on.tick;
      byEvent.set(note.on, { tick:note.on.tick + delta, deleted:!!change.delete });
      byEvent.set(note.off, { tick:note.off.tick + delta, deleted:!!change.delete });
    }
    const ordered = track.events.filter(event => !(byEvent.get(event)?.deleted ?? event.deleted)).slice().sort((a,b) => (byEvent.get(a)?.tick ?? a.tick) - (byEvent.get(b)?.tick ?? b.tick) || a.order - b.order);
    const associations = lyricVerseAssociations(track), extensions = melismasForTrack(track);
    for (const [lyric, association] of associations) {
      if (byEvent.get(lyric)?.deleted) continue;
      const i = ordered.indexOf(lyric), extension = extensions.get(lyric);
      if ((association.marker && ordered[i-1] !== association.marker) || (extension && ordered[i+1] !== extension.marker)) throw Error('Moving these lyrics would conflict with other events at the destination.');
    }
  }
  const matches = (event, state) => event.tick === state.tick && !!event.deleted === state.deleted && event.data.length === state.data.length && event.data.every((value,i) => value === state.data[i]);
  return {
    validate(forward) { for (const record of records) if (!doc.tracks.includes(record.track) || !record.track.events.includes(record.event) || !matches(record.event, forward ? record.before : record.after)) throw Error('Combined lyric history no longer matches the document.'); },
    apply(forward) { for (const record of records) { const state = forward ? record.after : record.before; record.event.tick = state.tick; record.event.deleted = state.deleted; record.event.data = state.data.slice(); record.track.modified = true; } doc.modified = true; },
  };
}
