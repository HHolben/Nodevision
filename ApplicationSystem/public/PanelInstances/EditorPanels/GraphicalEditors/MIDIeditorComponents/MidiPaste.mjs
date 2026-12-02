// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPaste.mjs
// This module validates and inserts an atomic single-track clipboard passage while preserving MIDI timing and velocity.
import { MidiIntervalIndex, observeInsertedMidiNote } from './MidiIntervalIndex.mjs';
import { liveRests } from './MidiRests.mjs';
export function insertMidiPassage(doc, track, channel, start, notes, validateOnly = false) {
  if (!doc.tracks.includes(track) || !track.endEvent || doc.division & 0x8000 || !Number.isInteger(channel) || channel < 0 || channel > 15 || !Number.isSafeInteger(start) || start < 0 || !Array.isArray(notes) || !notes.length || notes.length > 10000) throw Error('Invalid MIDI paste destination.');
  const overlay = new MidiIntervalIndex(), proposed = [];
  const paired = new Set(doc.notes.filter(note => note.track === track).flatMap(note => [note.on, note.off]));
  const unmatched = track.events.filter(event => !event.deleted && !paired.has(event) && [0x80,0x90].includes(event.data[0] & 0xf0));
  for (const item of notes) {
    const tick = start + item.offset, end = tick + item.duration;
    if (!Number.isSafeInteger(item.offset) || item.offset < 0 || !Number.isSafeInteger(item.duration) || item.duration < 1 || !Number.isSafeInteger(end) || end > track.endEvent.tick || !Number.isInteger(item.pitch) || item.pitch < 0 || item.pitch > 127 || !Number.isInteger(item.velocity) || item.velocity < 1 || item.velocity > 127) throw Error('Invalid passage or paste exceeds track end.');
    if (liveRests(doc,track).some(rest => rest.tick < end && rest.tick + rest.ticks > tick)) throw Error('Paste overlaps an authored rest.');
    if (unmatched.some(event => (event.data[0] & 15) === channel && event.data[1] === item.pitch)) throw Error('Paste conflicts with unmatched MIDI note events.');
    const note = { id: doc.nextId + proposed.length * 2, track, on: { tick, data: [0x90 | channel,item.pitch,item.velocity] }, off: { tick: end, data: [0x80 | channel,item.pitch,0] } };
    if (doc.noteIndex.query(track,channel,item.pitch,tick,end).length || overlay.query(track,channel,item.pitch,tick,end).length) throw Error('Paste overlaps a note of the same pitch and channel.');
    overlay.add(note); proposed.push(note);
  }
  if (validateOnly) return proposed;
  for (const note of proposed) {
    note.on.id = doc.nextId++; note.off.id = doc.nextId++; note.on.order = track.nextOrder++; note.off.order = track.nextOrder++;
    observeInsertedMidiNote(doc,note); track.events.push(note.on,note.off); doc.notes.push(note);
  }
  track.modified = doc.modified = true; return proposed;
}
