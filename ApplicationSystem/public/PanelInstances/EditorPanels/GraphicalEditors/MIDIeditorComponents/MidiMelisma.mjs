// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelisma.mjs
// This module stores a lyric extension endpoint in an adjacent versioned sequencer-specific MIDI event. The original lyric and sounding notes remain unchanged, and reversible operations retain event identity.
const prefix = 'Nodevision:melisma:1:';
function vlq(value) { const result = [value & 127]; while ((value = Math.floor(value / 128))) result.unshift((value & 127) | 128); return result; }
export function melismaMarkerData(end) { const bytes = [0x7d, ...new TextEncoder().encode(prefix + String(end))]; return [255, 127, ...vlq(bytes.length), ...bytes]; }
function markerEnd(event) {
  const data = event?.data; if (!data || event.deleted || data[0] !== 255 || data[1] !== 127) return null;
  let index = 2, length = 0, count = 0, byte;
  do { if (index >= data.length || ++count > 4) return null; byte = data[index++]; length = length * 128 + (byte & 127); } while (byte & 128);
  if (length !== data.length - index || data[index++] !== 0x7d) return null;
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(data.slice(index))); } catch { return null; }
  if (!text.startsWith(prefix) || !/^(0|[1-9][0-9]*)$/.test(text.slice(prefix.length))) return null;
  const end = Number(text.slice(prefix.length)); return Number.isSafeInteger(end) ? end : null;
}
export function melismasForTrack(track) {
  const result = new Map(), events = track.events.filter(event => !event.deleted).slice().sort((a, b) => a.tick - b.tick || a.order - b.order);
  for (let index = 0; index + 1 < events.length; index++) {
    const lyric = events[index], marker = events[index + 1];
    if (lyric.data[0] !== 255 || lyric.data[1] !== 5 || marker.tick !== lyric.tick) continue;
    const end = markerEnd(marker); if (end !== null && end > lyric.tick) result.set(lyric, { marker, end });
  }
  return result;
}
export function melismaForLyric(track, lyric) { return melismasForTrack(track).get(lyric) || null; }
export function prepareMelismaChange(doc, track, lyric, end) {
  if (!doc.tracks.includes(track) || !track.events.includes(lyric) || lyric.deleted || lyric.data[0] !== 255 || lyric.data[1] !== 5) throw Error('Select an existing lyric syllable.');
  if (end !== null && (!Number.isSafeInteger(end) || end <= lyric.tick || !track.endEvent || end > track.endEvent.tick)) throw Error('Extension endpoint must follow the lyric and remain inside the track.');
  const existing = melismaForLyric(track, lyric), before = existing?.end ?? null;
  if (before === end) return null;
  const next = end === null ? null : { id: doc.nextId++, tick: lyric.tick, order: lyric.order + 0.25, data: melismaMarkerData(end), deleted: true };
  return { kind: 'melisma', track, apply(forward) {
    if (!doc.tracks.includes(track) || lyric.deleted) throw Error('Melisma lyric is no longer available.');
    if (next && !track.events.includes(next)) track.events.push(next);
    if (existing) existing.marker.deleted = forward;
    if (next) next.deleted = !forward;
    track.modified = doc.modified = true;
  } };
}
export function preserveMelismaOnLyricChange(track, change) {
  if (!change) return null;
  const extension = melismaForLyric(track, change.event);
  if (!extension) return change;
  return { kind: change.kind, track, event: change.event, apply(forward) {
    change.apply(forward);
    if (!change.event.deleted && change.event.tick >= extension.end) { change.apply(!forward); throw Error('A lyric cannot move beyond its extension endpoint.'); }
    extension.marker.deleted = !!change.event.deleted; extension.marker.tick = change.event.tick;
  } };
}
