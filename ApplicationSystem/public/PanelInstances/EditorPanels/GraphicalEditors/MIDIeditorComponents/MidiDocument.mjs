// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs
// This module parses and serializes canonical Standard MIDI File events while preserving untouched file bytes and unrelated chunks. It validates note edits and maintains the indexes used by graphical editing and history.
import { MidiIntervalIndex, indexMidiNotes, observeInsertedMidiNote } from './MidiIntervalIndex.mjs';
import { createEmptyMidiBytes } from '../../../../utils/midiEmptyDocument.mjs';
import { indexAuthoredRests, liveRests } from './MidiRests.mjs';
// Standard MIDI File event model. Unmodified files are returned byte for byte.
const u32 = (b, p) => ((b[p] * 0x1000000) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3]) >>> 0;
const be32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function vlq(n) {
  if (!Number.isSafeInteger(n) || n < 0 || n > 0x0fffffff) throw new Error('MIDI delta out of range');
  const out = [n & 127];
  while ((n = Math.floor(n / 128))) out.unshift((n & 127) | 128);
  return out;
}
function readVlq(bytes, state, end) {
  let n = 0;
  for (let i = 0; i < 4; i++) {
    if (state.p >= end) throw new Error('Truncated MIDI variable-length quantity');
    const b = bytes[state.p++]; n = n * 128 + (b & 127);
    if (!(b & 128)) return n;
  }
  throw new Error('Invalid MIDI variable-length quantity');
}
export function parseMidiDocument(buffer) {
  const bytes = new Uint8Array(buffer).slice();
  if (bytes.length < 14 || String.fromCharCode(...bytes.slice(0, 4)) !== 'MThd') throw new Error('Invalid MIDI header');
  const headerLength = u32(bytes, 4);
  if (headerLength < 6 || 8 + headerLength > bytes.length) throw new Error('Invalid MIDI header length');
  const format = bytes[8] * 256 + bytes[9], trackCount = bytes[10] * 256 + bytes[11], division = bytes[12] * 256 + bytes[13];
  if (format > 2 || !trackCount || !division) throw new Error('Unsupported MIDI header');
  const doc = { original: bytes, format, division, chunks: [], tracks: [], notes: [], modified: false, nextId: 1 };
  let pos = 8 + headerLength;
  while (pos < bytes.length) {
    if (pos + 8 > bytes.length) throw new Error('Truncated MIDI chunk');
    const start = pos, name = String.fromCharCode(...bytes.slice(pos, pos + 4)), len = u32(bytes, pos + 4);
    pos += 8; const end = pos + len;
    if (end > bytes.length) throw new Error('Truncated MIDI chunk data');
    const chunk = { name, raw: bytes.slice(start, end) }; doc.chunks.push(chunk);
    if (name === 'MTrk') {
      const track = { events: [], chunk, index: doc.tracks.length }; chunk.track = track; doc.tracks.push(track);
      const state = { p: pos }; let tick = 0, running = null, order = 0;
      while (state.p < end) {
        tick += readVlq(bytes, state, end);
        if (state.p >= end) throw new Error('Truncated MIDI event');
        let status = bytes[state.p++], first = null;
        if (status < 128) { if (running === null) throw new Error('Invalid running status'); first = status; status = running; }
        else if (status < 0xf0) running = status;
        else running = null;
        let data;
        if (status < 0xf0) {
          const count = (status & 0xe0) === 0xc0 ? 1 : 2;
          data = first === null ? [] : [first];
          while (data.length < count) { if (state.p >= end || bytes[state.p] >= 128) throw new Error('Invalid MIDI channel event'); data.push(bytes[state.p++]); }
          data.unshift(status);
        } else if (status === 0xff || status === 0xf0 || status === 0xf7) {
          const prefix = [status];
          if (status === 0xff) { if (state.p >= end) throw new Error('Truncated meta event'); prefix.push(bytes[state.p++]); }
          const size = readVlq(bytes, state, end);
          if (state.p + size > end) throw new Error('Truncated MIDI event payload');
          data = prefix.concat(vlq(size), Array.from(bytes.subarray(state.p, state.p + size))); state.p += size;
        } else throw new Error(`Unsupported MIDI system event 0x${status.toString(16)}`);
        track.events.push({ id: doc.nextId++, tick, order: order++, data });
      }
      const pending = new Map();
      for (const event of track.events) {
        const [status, pitch, velocity] = event.data, type = status & 0xf0;
        if (type !== 0x80 && type !== 0x90) continue;
        const key = `${status & 15}:${pitch}`;
        if (type === 0x90 && velocity > 0) {
          if (!pending.has(key)) pending.set(key, []);
          pending.get(key).push(event);
        } else {
          const queue = pending.get(key); const on = queue?.[queue.head || 0];
          if (on) queue.head = (queue.head || 0) + 1;
          if (on) doc.notes.push({ id: on.id, track, on, off: event });
        }
      }
    }
    pos = end;
  }
  if (doc.tracks.length !== trackCount) throw new Error('MIDI track count does not match header');
  doc.initiallyEmpty = doc.notes.length === 0 && doc.tracks.every(track => track.events.every(event => ![0x80, 0x90].includes(event.data[0] & 0xf0)));
  indexMidiNotes(doc);
  indexAuthoredRests(doc);
  return doc;
}
export function createEmptyMidiDocument() { return parseMidiDocument(createEmptyMidiBytes()); }
export function serializeMidiDocument(doc) {
  if (!doc.modified) return doc.original.slice().buffer;
  const result = [...doc.original.slice(0, 8 + u32(doc.original, 4))];
  result[8] = (doc.format >> 8) & 255; result[9] = doc.format & 255;
  result[10] = (doc.tracks.length >> 8) & 255; result[11] = doc.tracks.length & 255;
  for (const chunk of doc.chunks) {
    if (!chunk.track || !chunk.track.modified) { for (const byte of chunk.raw) result.push(byte); continue; }
    const events = chunk.track.events.filter(e => !e.deleted).slice().sort((a, b) => a.tick - b.tick || ((a.data[0] === 255 && a.data[1] === 47) - (b.data[0] === 255 && b.data[1] === 47)) || a.order - b.order);
    const data = []; let last = 0;
    for (const event of events) { for (const byte of vlq(event.tick - last)) data.push(byte); for (const byte of event.data) data.push(byte); last = event.tick; }
    result.push(77, 84, 114, 107, ...be32(data.length)); for (const byte of data) result.push(byte);
  }
  return Uint8Array.from(result).buffer;
}
export function editMidiNotes(doc, changes) {
  // Each transaction records just affected fields/events, not the document.
  const undo = [];
  const profile = Array.isArray(globalThis.__midiScoreProfile) ? globalThis.__midiScoreProfile : null;
  let stageStart = profile ? performance.now() : 0;
  if (new Set(changes.map(change => change.note)).size !== changes.length) throw new Error('Duplicate note in MIDI transaction');
  for (const change of changes) {
    const note = change.note;
    if (!note || !doc.tracks.includes(note.track) || !doc.noteSet.has(note) || note.on.deleted || note.off.deleted) throw new Error('Note is no longer editable');
    if ((change.duration !== undefined || change.tick !== undefined) && (doc.division & 0x8000)) throw new Error('Duration editing is unavailable for SMPTE time division');
    if (change.pitch !== undefined && (!Number.isInteger(change.pitch) || change.pitch < 0 || change.pitch > 127)) throw new Error('Invalid note pitch');
    if (change.duration !== undefined && (!Number.isSafeInteger(change.duration) || change.duration < 1)) throw new Error('Invalid note duration');
    if (change.tick !== undefined && (!Number.isSafeInteger(change.tick) || change.tick < 0)) throw new Error('Invalid note position');
    const end = note.track.endEvent;
    if ((change.duration !== undefined || change.tick !== undefined) && end && (change.tick ?? note.on.tick) + (change.duration ?? note.off.tick - note.on.tick) > end.tick) throw new Error('Duration would extend beyond the end of the track');
  }
  // The overlay holds the complete proposed group while excluding its old
  // intervals from the canonical index. This permits simultaneous swaps.
  const changedNotes = new Set(changes.map(change => change.note));
  const overlay = new MidiIntervalIndex();
  for (const change of changes) {
    if (change.delete) continue;
    const note = change.note;
    overlay.add(note, { start: change.tick ?? note.on.tick, end: (change.tick ?? note.on.tick) + (change.duration ?? (note.off.tick - note.on.tick)), pitch: change.pitch ?? note.on.data[1], deleted: false });
  }
  for (const change of changes) {
    if (change.delete || (change.pitch === undefined && change.duration === undefined && change.tick === undefined)) continue;
    const note = change.note, pitch = change.pitch ?? note.on.data[1];
    const start = change.tick ?? note.on.tick, end = start + (change.duration ?? (note.off.tick - note.on.tick));
    const channel = note.on.data[0] & 15;
    if (doc.noteIndex.query(note.track, channel, pitch, start, end).some(other => !changedNotes.has(other)) ||
        overlay.query(note.track, channel, pitch, start, end).some(other => other !== note)) {
      throw new Error('Overlapping notes of the same pitch and channel cannot be edited safely.');
    }
  }
  if (profile) { profile.push({ stage: 'transactionValidation', ms: performance.now() - stageStart }); stageStart = performance.now(); }
  for (const change of changes) {
    const { note } = change;
    undo.push({ note, pitch: note.on.data[1], offPitch: note.off.data[1], offTick: note.off.tick, deleted: !!note.on.deleted });
    const duration = change.duration ?? note.off.tick - note.on.tick;
    if (change.pitch !== undefined) note.on.data[1] = note.off.data[1] = change.pitch;
    if (change.tick !== undefined) note.on.tick = change.tick;
    if (change.duration !== undefined || change.tick !== undefined) note.off.tick = note.on.tick + duration;
    if (change.delete) note.on.deleted = note.off.deleted = true;
    note.track.modified = doc.modified = true;
  }
  if (profile) profile.push({ stage: 'eventModificationInclusive', ms: performance.now() - stageStart });
  return undo;
}

export function insertMidiNote(doc, reference, pitch, duration, location = null) {
  const profile = Array.isArray(globalThis.__midiScoreProfile) ? globalThis.__midiScoreProfile : null;
  let stageStart = profile ? performance.now() : 0;
  if (doc.division & 0x8000) throw new Error('Note insertion is unavailable for SMPTE time division');
  if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127 || !Number.isSafeInteger(duration) || duration < 1) throw new Error('Invalid inserted note');
  if (!location && !reference && doc.tracks.some(track => doc.noteOrder.count(track))) throw new Error('Select a note to choose its track, channel and velocity');
  const track = location?.track || reference?.track || doc.tracks[0];
  if (!doc.tracks.includes(track) || (reference && reference.track !== track)) throw new Error('Invalid insertion track');
  const empty = !reference && doc.noteOrder.count(track) === 0;
  if (!empty && (!reference || !doc.noteSet.has(reference) || reference.on.deleted || reference.off.deleted)) throw new Error('Choose a note boundary to identify its track and channel');
  if (empty && (location ? [track] : doc.tracks).some(candidate => candidate.events.some(event => !event.deleted && [0x80, 0x90].includes(event.data[0] & 0xf0)))) throw new Error('Cannot insert into a score with unmatched MIDI note events');
  const start = location?.tick ?? (empty ? 0 : reference.off.tick), end = start + duration;
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(end)) throw new Error('Invalid insertion tick');
  if (liveRests(doc,track).some(rest => rest.tick < end && rest.tick + rest.ticks > start)) throw new Error('Inserted note would overlap an authored rest.');
  const channel = location?.channel ?? 0;
  if (!Number.isInteger(channel) || channel < 0 || channel > 15) throw new Error('Invalid insertion channel');
  const endEvent = track.endEvent;
  if (empty && !endEvent) throw new Error('Cannot insert a first note without an end-of-track event');
  // Extend only a genuinely final track marker; preserve every unrelated event.
  const extendEnd = endEvent && end > endEvent.tick && (empty || start >= endEvent.tick) &&
    !track.events.some(event => event !== endEvent && !event.deleted && event.tick > endEvent.tick);
  if (endEvent && end > endEvent.tick && !extendEnd) throw new Error('Inserted note would extend beyond the end of the track');
  const onStatus = empty ? 0x90 | channel : reference.on.data[0], offStatus = empty ? 0x80 | channel : reference.off.data[0];
  if (doc.noteIndex.query(track, onStatus & 15, pitch, start, end).length) throw new Error('Inserted note would overlap the same pitch and channel.');
  if (profile) { profile.push({ stage: 'transactionValidation', ms: performance.now() - stageStart }); stageStart = performance.now(); }
  const order = track.nextOrder; track.nextOrder += 2;
  if (extendEnd) endEvent.tick = end;
  const on = { id: doc.nextId++, tick: start, order, data: [onStatus, pitch, empty ? 100 : reference.on.data[2]] };
  const off = { id: doc.nextId++, tick: end, order: order + 1, data: [offStatus, pitch, empty ? 0 : reference.off.data[2]] };
  const note = { id: on.id, track, on, off }; observeInsertedMidiNote(doc, note);
  track.events.push(note.on, note.off); doc.notes.push(note); track.modified = doc.modified = true;
  if (profile) profile.push({ stage: 'eventModificationInclusive', ms: performance.now() - stageStart });
  return note;
}
