// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiVerses.mjs
// This module preserves verse definitions and lyric associations in versioned sequencer-specific MIDI events. Standard lyric events remain authoritative for text and timing, and all changes participate in MIDI history.
import { melismasForTrack } from './MidiMelisma.mjs';
const prefix = 'Nodevision:verses:1:';
const marker = 'Nodevision:verse-lyric:1:';
const encoder = new TextEncoder();
function vlq(value) { const out = [value & 127]; while ((value = Math.floor(value / 128))) out.unshift((value & 127) | 128); return out; }
function meta(text) { const bytes = [0x7d, ...encoder.encode(text)]; return [255, 127, ...vlq(bytes.length), ...bytes]; }
function read(event) {
  const d = event.data; if (event.deleted || d[0] !== 255 || d[1] !== 127) return '';
  let i = 2, length = 0, count = 0, byte;
  do { if (i >= d.length || ++count > 4) return ''; byte = d[i++]; length = length * 128 + (byte & 127); } while (byte & 128);
  if (length !== d.length - i || d[i++] !== 0x7d) return '';
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(d.slice(i))); } catch { return ''; }
}
export function verseLyricMarkerData(id) { return meta(marker + id); }
function definitions(event) {
  const text = read(event); if (!text.startsWith(prefix)) return null;
  try {
    const list = JSON.parse(text.slice(prefix.length));
    if (!Array.isArray(list) || !list.length || list.length > 64 || !list.some(verse => verse?.id === '1')) return null;
    const ids = new Set();
    for (const verse of list) {
      if (!verse || typeof verse.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(verse.id) || ids.has(verse.id) || typeof verse.name !== 'string' || verse.name.length > 128 || typeof verse.visible !== 'boolean') return null;
      ids.add(verse.id);
    }
    return list;
  } catch { return null; }
}
export function versesForTrack(track) {
  let result = null;
  for (const event of track?.events || []) result = definitions(event) || result;
  return result || [{ id: '1', name: 'Verse 1', visible: true }];
}
export function lyricVerseAssociations(track) {
  const result = new Map(), ordered = (track?.events || []).filter(event => !event.deleted).slice().sort((a, b) => a.tick - b.tick || a.order - b.order);
  let previous = null;
  const known = new Set(versesForTrack(track).map(verse => verse.id));
  for (const event of ordered) {
    if (event.data[0] === 255 && event.data[1] === 5) {
      const text = previous && previous.tick === event.tick ? read(previous) : '';
      const candidate = text.startsWith(marker) ? text.slice(marker.length) : '';
      const id = /^[a-zA-Z0-9-]{1,64}$/.test(candidate) && known.has(candidate) ? candidate : '1';
      result.set(event, { id, marker: id === '1' ? null : previous });
    }
    previous = event;
  }
  return result;
}
function transaction(doc, track, added, removed, kind) {
  return { kind, track, apply(forward) {
    if (!doc.tracks.includes(track)) throw Error('Verse track is no longer available.');
    for (const event of added) if (!track.events.includes(event)) track.events.push(event);
    for (const event of added) event.deleted = !forward;
    for (const event of removed) event.deleted = forward;
    track.modified = doc.modified = true;
  } };
}
export function prepareVerseDefinitions(doc, track, list, deletedId = null) {
  if (!doc.tracks.includes(track)) throw Error('Verse track is no longer available.');
  const test = { data: meta(prefix + JSON.stringify(list)), deleted: false };
  if (!definitions(test)) throw Error('Invalid verse definitions.');
  const old = track.events.filter(event => definitions(event));
  const removed = [...old];
  if (deletedId) {
    const extensions = melismasForTrack(track);
    for (const [event, association] of lyricVerseAssociations(track)) if (association.id === deletedId) { removed.push(event); if (association.marker) removed.push(association.marker); const extension = extensions.get(event); if (extension) removed.push(extension.marker); }
  }
  const added = { id: doc.nextId++, tick: 0, order: track.nextOrder++, data: test.data, deleted: true };
  return transaction(doc, track, [added], removed, 'verses');
}
export function prepareVerseLyricChange(doc, track, change, verseId) {
  if (!change || verseId === '1') return change;
  if (!versesForTrack(track).some(verse => verse.id === verseId)) throw Error('The selected lyric verse is unavailable.');
  const existing = lyricVerseAssociations(track).get(change.event);
  if (existing && existing.id !== verseId) throw Error('Lyric belongs to another verse.');
  const created = !existing && change.event.deleted;
  const tag = created ? { id: doc.nextId++, tick: change.event.tick, order: change.event.order - 0.5, data: meta(marker + verseId), deleted: true } : existing?.marker;
  return { kind: 'lyric', track, event: change.event, apply(forward) {
    change.apply(forward);
    if (tag) { if (!track.events.includes(tag)) track.events.push(tag); tag.tick = change.event.tick; tag.deleted = !!change.event.deleted; }
  } };
}
