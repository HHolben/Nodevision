// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyricClipboard.mjs
// This module encodes exact-onset lyric associations and validates same-track clipboard paste before creating new MIDI events.
import { lyricsForTrack } from './MidiLyrics.mjs';
import { versesForTrack, verseLyricMarkerData } from './MidiVerses.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
const identities = new WeakMap();
function identity(track) {
  if (!identities.has(track)) identities.set(track, Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''));
  return identities.get(track);
}
function vlq(n) { const out = [n & 127]; while ((n = Math.floor(n / 128))) out.unshift((n & 127) | 128); return out; }
function lyricData(text) { const bytes = [...new TextEncoder().encode(text)]; return [255, 5, ...vlq(bytes.length), ...bytes]; }
export function collectClipboardLyrics(doc, notes, mode, activeVerse) {
  const track = notes[0].track;
  if (notes.some(note => note.track !== track)) throw Error('Combined copy currently supports one track at a time.');
  const selected = new Set(notes), first = Math.min(...notes.map(note => note.on.tick)), extensions = melismasForTrack(track);
  const incomplete = new Set(doc.notes.filter(note => note.track === track && !note.on.deleted && !note.off.deleted && !selected.has(note)).map(note => note.on.tick));
  const complete = new Set(notes.filter(note => !incomplete.has(note.on.tick)).map(note => note.on.tick));
  const lyrics = lyricsForTrack(track)
    .filter(item => complete.has(item.tick) && (mode !== 'active' || item.verseId === activeVerse(track)))
    .map(item => ({
      offset: item.tick - first,
      text: item.text,
      verse: item.verseId,
      melisma: extensions.has(item.event) ? extensions.get(item.event).end - item.tick : null,
    }));
  const used = new Set(lyrics.map(item => item.verse));
  return { source:identity(track), verses:versesForTrack(track).filter(verse => used.has(verse.id)).map(({id,name}) => ({id,name})), lyrics };
}
export function prepareClipboardLyrics(doc, track, tick, passage, notes, scale) {
  if (passage.source !== identity(track)) throw Error('Combined paste currently requires the original open track; cross-track or reopened-file verse mapping is unavailable.');
  if (!Array.isArray(passage.verses) || passage.verses.length > 64 || !Array.isArray(passage.lyrics) || passage.lyrics.length > 10000) throw Error('Invalid lyric clipboard data.');
  const definitions = versesForTrack(track), mapping = new Map();
  for (const verse of passage.verses) {
    if (!verse || typeof verse.id !== 'string' || typeof verse.name !== 'string' || mapping.has(verse.id) || !definitions.some(item => item.id === verse.id && item.name === verse.name)) throw Error('Copied verse definitions no longer match the destination track.');
    mapping.set(verse.id, verse);
  }
  const existing = new Set(lyricsForTrack(track).map(item => `${item.verseId}:${item.tick}`)), planned = new Set(), events = [];
  const onsets = new Set(notes.map(note => note.offset));
  for (const item of passage.lyrics) {
    const offset = item?.offset * scale, duration = item?.melisma === null ? null : item?.melisma * scale, at = tick + offset;
    const invalidExtension = duration !== null &&
      (!Number.isSafeInteger(duration) || duration <= 0 || at + duration > track.endEvent.tick);
    if (!item || typeof item.text !== 'string' || item.text.length > 8192 || !mapping.has(item.verse) ||
        !Number.isSafeInteger(offset) || offset < 0 || !onsets.has(offset) ||
        !Number.isSafeInteger(at) || at > track.endEvent.tick || invalidExtension) {
      throw Error('Invalid lyric or melisma in MIDI clipboard passage.');
    }
    const key = `${item.verse}:${at}`; if (existing.has(key) || planned.has(key)) throw Error('A lyric already occupies this verse and destination tick.'); planned.add(key);
    if (item.verse !== '1') events.push({ tick:at, data:verseLyricMarkerData(item.verse) });
    events.push({ tick:at, data:lyricData(item.text) });
    if (duration !== null) events.push({ tick:at, data:melismaMarkerData(at + duration) });
  }
  return events;
}
export function insertClipboardLyrics(doc, track, prepared) {
  const events = prepared.map(item => ({ id:doc.nextId++, tick:item.tick, order:track.nextOrder++, data:item.data.slice(), deleted:false }));
  const snapshots = events.map(event => ({tick:event.tick, order:event.order, data:event.data.slice()}));
  track.events.push(...events); track.modified = doc.modified = true;
  const inserted = new Set(events), keys = new Set(lyricsForTrack(track).filter(item => inserted.has(item.event)).map(item => `${item.verseId}:${item.tick}`));
  return {
    // Validate all metadata before note history replay mutates the document.
    validate(forward) {
      for (const [index, event] of events.entries()) {
        const original = snapshots[index];
        const changed = event.tick !== original.tick || event.order !== original.order ||
          event.data.length !== original.data.length || event.data.some((value, i) => value !== original.data[i]);
        if (!doc.tracks.includes(track) || !track.events.includes(event) || !!event.deleted !== forward || changed) {
          throw Error('Pasted lyric history no longer matches the document.');
        }
      }
      if (forward && lyricsForTrack(track).some(item => !inserted.has(item.event) && keys.has(`${item.verseId}:${item.tick}`))) {
        throw Error('Pasted lyric history conflicts with a destination lyric.');
      }
    },
    apply(forward) {
      for (const event of events) event.deleted = !forward;
      track.modified = doc.modified = true;
    },
  };
}
