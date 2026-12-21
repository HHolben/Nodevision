// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRests.mjs
// This module represents authored rests as versioned track metadata whose event tick and payload are the canonical timing and notation state. It validates track-local, non-ripple transactions and leaves unrelated MIDI events untouched.
import { NOTATION_RHYTHMS } from './MidiRhythmValues.mjs';

const prefix = 'Nodevision:notation:1:rest:';
const suppressedPrefix = 'Nodevision:notation:1:silence:';
const bytes = new TextEncoder();
function payload(duration, channel, suppressed = false) {
  const data = [0x7d, ...bytes.encode(`${suppressed ? suppressedPrefix : prefix}${duration}:${channel}`)];
  return [255, 127, data.length, ...data];
}
function decode(doc, event) {
  const data = event.data;
  if (data[0] !== 255 || data[1] !== 127 || data[2] !== data.length - 3 || data[3] !== 0x7d) return null;
  const text = String.fromCharCode(...data.slice(4));
  const suppressed = text.startsWith(suppressedPrefix), start = suppressed ? suppressedPrefix : prefix;
  if (!text.startsWith(start)) return null;
  const match = /^(wd|w|hd|h|qd|q|8d|8|16d|16|32d|32|64d|64|128d|128|256d|256|t[1-9]\d{0,8}):(0|[1-9]|1[0-5])$/.exec(text.slice(start.length));
  if (!match || !Number.isSafeInteger(ticksForRest(doc, match[1]))) return null;
  return { duration:match[1], channel:Number(match[2]), suppressed };
}
export function ticksForRest(doc, duration) {
  if(/^t[1-9]\d{0,8}$/.test(duration || '')) {const ticks=Number(duration.slice(1));return !(doc.division&0x8000) && ticks<=0x0fffffff ? ticks : NaN;}
  const beats = NOTATION_RHYTHMS.find(([name]) => name === duration)?.[1];
  const ticks = beats * doc.division;
  return !(doc.division & 0x8000) && Number.isSafeInteger(ticks) && ticks > 0 ? ticks : NaN;
}
function wrap(doc, track, event) {
  return { id:event.id, track, event,
    get tick() { return event.tick; },
    get duration() { return decode(doc, event)?.duration; },
    get channel() { return decode(doc, event)?.channel; },
    get suppressed() { return decode(doc, event)?.suppressed; },
    get ticks() { return ticksForRest(doc, this.duration); },
    get deleted() { return Boolean(event.deleted); } };
}
export function makeAuthoredRest(doc, track, tick, duration, channel) {
  const event = { id:doc.nextId++, tick, order:track.nextOrder++, data:payload(duration,channel), deleted:true };
  return wrap(doc,track,event);
}
export function indexAuthoredRests(doc) {
  doc.rests = [];
  for (const track of doc.tracks) for (const event of track.events) {
    if (decode(doc, event)) doc.rests.push(wrap(doc, track, event));
  }
}
export function liveRests(doc, track, {includeSuppressed = false} = {}) {
  return (doc.rests || []).filter(rest => !rest.deleted && (includeSuppressed || !rest.suppressed) && (!track || rest.track === track));
}

// Changes are validated as a group before any event or end marker is modified.
export function prepareRestChange(doc, specifications, noteChanges = []) {
  if (!specifications.length) return null;
  const changes = specifications.map(spec => {
    const track = spec.track || spec.rest?.track;
    if (!doc.tracks.includes(track)) throw Error('Invalid rest track.');
    const old = spec.rest;
    if (old && (!(doc.rests || []).includes(old) || old.deleted)) throw Error('Rest is no longer editable.');
    const duration = spec.duration ?? old?.duration, tick = spec.tick ?? old?.tick;
    const channel = spec.channel ?? old?.channel ?? 0, suppressed=spec.suppressed ?? old?.suppressed ?? false, ticks = ticksForRest(doc, duration);
    if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isSafeInteger(ticks) || !Number.isInteger(channel) || channel < 0 || channel > 15) throw Error('Invalid rest duration or position.');
    const event = old?.event || { id:doc.nextId++, tick, order:track.nextOrder++, data:payload(duration,channel,suppressed), deleted:true };
    const rest = old || wrap(doc, track, event);
    return { track, rest, event, before:{ tick:event.tick, data:event.data.slice(), deleted:!!event.deleted },
      after:{ tick, data:payload(duration,channel,suppressed), deleted:Boolean(spec.delete) }, ticks };
  });
  if (new Set(changes.map(item => item.event)).size !== changes.length) throw Error('Duplicate rest in transaction.');
  const changing = new Set(changes.map(item => item.rest));
  const proposedNotes = new Map(noteChanges.map(change => [change.note,change]));
  const projected = changes.filter(item => !item.after.deleted);
  for (const item of projected) {
    const start = item.after.tick, end = start + item.ticks;
    if (!Number.isSafeInteger(end)) throw Error('Invalid rest end.');
    const paired = new Set(doc.notes.filter(note => note.track === item.track).flatMap(note => [note.on,note.off]));
    if (item.track.events.some(event => !event.deleted && !paired.has(event) && [0x80,0x90].includes(event.data[0] & 0xf0))) throw Error('Cannot edit rests in a track with unmatched MIDI notes.');
    if (doc.notes.some(note => {
      const change=proposedNotes.get(note); if (note.track!==item.track || note.on.deleted || note.off.deleted || change?.delete) return false;
      const onset=change?.tick ?? note.on.tick, offset=onset+(change?.duration ?? note.off.tick-note.on.tick);
      return onset<end && offset>start;
    })) throw Error('A rest cannot overlap sounding notes in this track.');
    if (liveRests(doc,item.track).some(other => !changing.has(other) && other.tick < end && other.tick + other.ticks > start) || projected.some(other => other !== item && other.track === item.track && other.after.tick < end && other.after.tick + other.ticks > start)) throw Error('A rest cannot overlap another authored rest.');
  }
  const ends = new Map();
  for (const item of projected) {
    const marker = item.track.endEvent, end = item.after.tick + item.ticks;
    if (!marker) throw Error('The track has no end marker.');
    if (end > marker.tick) {
      if (item.track.events.some(event => event !== marker && !event.deleted && event.tick > marker.tick)) throw Error('Cannot safely extend the track end.');
      const entry = ends.get(item.track) || { event:marker, before:marker.tick, after:marker.tick };
      entry.after = Math.max(entry.after,end); ends.set(item.track,entry);
    }
  }
  function validate(forward) {
    for (const item of changes) {
      const expected = forward ? item.before : item.after;
      if (!doc.tracks.includes(item.track) || item.event.tick !== expected.tick || !!item.event.deleted !== expected.deleted || String(item.event.data) !== String(expected.data)) throw Error('Rest history no longer matches the document.');
    }
    for (const [track, end] of ends) {
      const expected = forward ? end.before : end.after;
      if (end.event.tick !== expected || (!forward && track.events.some(event => event !== end.event && !event.deleted && !changes.some(item => item.event === event) && event.tick > end.before))) throw Error('Track end no longer matches rest history.');
    }
  }
  return { kind:'rests', track:changes[0].track, rests:changes.map(item => item.rest), validate, apply(forward) {
    validate(forward);
    for (const item of changes) {
      if (!item.track.events.includes(item.event)) item.track.events.push(item.event);
      if (!doc.rests.includes(item.rest)) doc.rests.push(item.rest);
      const target = forward ? item.after : item.before;
      item.event.tick = target.tick; item.event.data = target.data.slice(); item.event.deleted = target.deleted;
      item.track.modified = true;
    }
    for (const [,end] of ends) end.event.tick = forward ? end.after : end.before;
    doc.modified = true;
  } };
}
