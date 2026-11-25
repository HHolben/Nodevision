// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackTransactions.mjs
// This module prepares reversible MIDI track and track-name transactions while retaining canonical track and event identities. It updates derived note indexes only for the affected track and preserves unrelated chunks and events.
import { trackChannels } from './MidiPrograms.mjs';

function vlq(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0x0fffffff) throw new Error('Track name is too long');
  const result = [value & 127];
  while ((value = Math.floor(value / 128))) result.unshift((value & 127) | 128);
  return result;
}
function nameData(name) {
  const bytes = [...new TextEncoder().encode(name)];
  return [255, 3, ...vlq(bytes.length), ...bytes];
}
export function unusedMidiChannel(doc) {
  const used = new Set(doc.tracks.flatMap(trackChannels));
  for (let channel = 0; channel < 16; channel++) if (channel !== 9 && !used.has(channel)) return channel;
  return null;
}
function renumber(doc) { doc.tracks.forEach((track, index) => { track.index = index; }); }
function removeNotes(doc, track) {
  const removed = [];
  doc.notes.forEach((note, index) => { if (note.track === track) { removed.push({ note, index }); doc.noteIndex.remove(note); doc.noteOrder.remove(note); doc.noteSet.delete(note); } });
  doc.notes = doc.notes.filter(note => note.track !== track);
  return removed;
}
function restoreNotes(doc, notes) {
  const restored = [], source = doc.notes; let current = 0, inserted = 0;
  for (let i = 0; i < source.length + notes.length; i++) {
    if (inserted < notes.length && notes[inserted].index === i) restored.push(notes[inserted++].note);
    else restored.push(source[current++]);
  }
  doc.notes = restored;
  for (const { note } of notes) { doc.noteSet.add(note); doc.noteIndex.add(note); doc.noteOrder.add(note); }
}
// Keep track, chunk, and note indexes consistent across reversible structural edits.
function structuralChange(doc, track, chunk, trackIndex, chunkIndex, adding, oldFormat) {
  let present = !adding, removed = [];
  return {
    kind: 'structure', track,
    apply(forward) {
      const shouldExist = forward === adding;
      if (present === shouldExist || doc.tracks.includes(track) !== present) throw new Error('MIDI track history no longer matches the document');
      if (shouldExist) {
        doc.tracks.splice(trackIndex, 0, track); doc.chunks.splice(chunkIndex, 0, chunk); restoreNotes(doc, removed);
      } else {
        if (doc.tracks.length <= 1) throw new Error('A MIDI file must retain at least one track');
        removed = removeNotes(doc, track); doc.tracks.splice(doc.tracks.indexOf(track), 1); doc.chunks.splice(doc.chunks.indexOf(chunk), 1);
      }
      present = shouldExist;
      doc.format = adding && forward && oldFormat === 0 ? 1 : oldFormat;
      renumber(doc); doc.modified = true;
    },
  };
}
export function prepareAddTrack(doc, channel = unusedMidiChannel(doc)) {
  if (doc.tracks.length >= 65535) throw new Error('MIDI track limit reached');
  if (!Number.isInteger(channel) || channel < 0 || channel > 15 || channel === 9) throw new Error('No unused melodic MIDI channel is available');
  const index = doc.tracks.length, name = `Track ${index + 1}`;
  const track = { index, events: [], nextOrder: 3, modified: true };
  const chunk = { name: 'MTrk', raw: new Uint8Array(), track }; track.chunk = chunk;
  track.events.push({ id: doc.nextId++, tick: 0, order: 0, data: nameData(name) });
  track.events.push({ id: doc.nextId++, tick: 0, order: 1, data: [0xc0 | channel, 0] });
  track.endEvent = { id: doc.nextId++, tick: 0, order: 2, data: [255, 47, 0] }; track.events.push(track.endEvent);
  return structuralChange(doc, track, chunk, index, doc.chunks.length, true, doc.format);
}
export function prepareDeleteTrack(doc, track) {
  const index = doc.tracks.indexOf(track), chunkIndex = doc.chunks.indexOf(track?.chunk);
  if (index < 0 || chunkIndex < 0) throw new Error('Invalid MIDI track');
  if (doc.tracks.length <= 1) throw new Error('A MIDI file must retain at least one track');
  return structuralChange(doc, track, track.chunk, index, chunkIndex, false, doc.format);
}
export function prepareRenameTrack(doc, track, name) {
  if (!doc.tracks.includes(track)) throw new Error('Invalid MIDI track');
  const data = nameData(String(name));
  const existing = track.events.find(event => !event.deleted && event.data[0] === 255 && event.data[1] === 3);
  const event = existing || { id: doc.nextId++, tick: 0, order: -1, data, deleted: true };
  const before = { data: event.data, deleted: !!event.deleted }, after = { data, deleted: false };
  if (existing && String(before.data) === String(data)) return null;
  return { kind: 'name', track, apply(forward) {
    const expected = forward ? before : after, target = forward ? after : before;
    if (event.data !== expected.data || !!event.deleted !== expected.deleted) throw new Error('MIDI track-name history no longer matches the document');
    if (!track.events.includes(event)) track.events.push(event);
    event.data = target.data; event.deleted = target.deleted; track.modified = doc.modified = true;
  } };
}
