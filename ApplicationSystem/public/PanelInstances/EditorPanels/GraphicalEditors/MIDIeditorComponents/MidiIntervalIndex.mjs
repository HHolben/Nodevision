// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiIntervalIndex.mjs
// This module maintains track, channel and pitch interval indexes for canonical MIDI notes and synchronizes them with the document's ordered note index when events change.
import { MidiNoteOrder } from './MidiNoteOrder.mjs';
// AVL interval trees keyed by (start tick, note ID), partitioned by track,
// channel and pitch. maxEnd prunes subtrees that cannot intersect a query.
const height = n => n?.height || 0;
const maxEnd = n => n?.maxEnd ?? -Infinity;
function refresh(n) { n.height = 1 + Math.max(height(n.left), height(n.right)); n.maxEnd = Math.max(n.end, maxEnd(n.left), maxEnd(n.right)); return n; }
function rotateRight(n) { const x = n.left; n.left = x.right; x.right = n; refresh(n); return refresh(x); }
function rotateLeft(n) { const x = n.right; n.right = x.left; x.left = n; refresh(n); return refresh(x); }
function balance(n) {
  refresh(n);
  if (height(n.left) - height(n.right) > 1) { if (height(n.left.left) < height(n.left.right)) n.left = rotateLeft(n.left); return rotateRight(n); }
  if (height(n.right) - height(n.left) > 1) { if (height(n.right.right) < height(n.right.left)) n.right = rotateRight(n.right); return rotateLeft(n); }
  return n;
}
const compare = (start, id, n) => start - n.start || id - n.id;
function insert(root, node) {
  if (!root) return node;
  if (compare(node.start, node.id, root) < 0) root.left = insert(root.left, node);
  else root.right = insert(root.right, node);
  return balance(root);
}
function remove(root, start, id) {
  if (!root) return null;
  const c = compare(start, id, root);
  if (c < 0) root.left = remove(root.left, start, id);
  else if (c > 0) root.right = remove(root.right, start, id);
  else {
    if (!root.left) return root.right;
    if (!root.right) return root.left;
    let successor = root.right; while (successor.left) successor = successor.left;
    root.start = successor.start; root.end = successor.end; root.id = successor.id; root.note = successor.note;
    root.right = remove(root.right, successor.start, successor.id);
  }
  return balance(root);
}
function visit(root, start, end, result) {
  if (!root || root.maxEnd <= start) return;
  if (root.left?.maxEnd > start) visit(root.left, start, end, result);
  if (root.start < end && root.end > start && root.start < root.end) result.push(root.note);
  if (root.start < end) visit(root.right, start, end, result);
}
export class MidiIntervalIndex {
  constructor() { this.tracks = new Map(); this.entries = new Map(); }
  add(note, state = note) {
    const start = state.start ?? note.on.tick, end = state.end ?? note.off.tick;
    const channel = state.channel ?? (note.on.data[0] & 15), pitch = state.pitch ?? note.on.data[1];
    if (state.deleted ?? (note.on.deleted || note.off.deleted)) return;
    const key = channel * 128 + pitch;
    let buckets = this.tracks.get(note.track); if (!buckets) this.tracks.set(note.track, buckets = new Map());
    const node = { note, id: note.id, start, end, height: 1, maxEnd: end, left: null, right: null };
    buckets.set(key, insert(buckets.get(key), node)); this.entries.set(note, { track: note.track, key, start, id: note.id });
  }
  remove(note) {
    const e = this.entries.get(note); if (!e) return;
    const buckets = this.tracks.get(e.track), root = remove(buckets.get(e.key), e.start, e.id);
    if (root) buckets.set(e.key, root); else buckets.delete(e.key);
    if (!buckets.size) this.tracks.delete(e.track);
    this.entries.delete(note);
  }
  query(track, channel, pitch, start, end) {
    if (!(start < end)) return [];
    const result = []; visit(this.tracks.get(track)?.get(channel * 128 + pitch), start, end, result); return result;
  }
  queryTrack(track, start, end) {
    if (!(start < end)) return [];
    const result = [];
    for (const root of this.tracks.get(track)?.values() || []) visit(root, start, end, result);
    return result;
  }
}

function updateObservedIndexes(doc, note, change) {
  const profile = globalThis.__midiScoreProfile;
  if (!Array.isArray(profile)) {
    doc.noteIndex.remove(note); doc.noteOrder.remove(note); change(); doc.noteIndex.add(note); doc.noteOrder.add(note); return;
  }
  let start = performance.now(); doc.noteIndex.remove(note); let interval = performance.now() - start;
  start = performance.now(); doc.noteOrder.remove(note); let order = performance.now() - start;
  change();
  start = performance.now(); doc.noteIndex.add(note); interval += performance.now() - start;
  start = performance.now(); doc.noteOrder.add(note); order += performance.now() - start;
  profile.push({ stage: 'intervalIndex', ms: interval }, { stage: 'orderedIndex', ms: order });
}

// Keep derived intervals in sync even if existing event fields are changed by
// another consumer. Only paired note events need observation.
export function indexMidiNotes(doc) {
  const index = new MidiIntervalIndex(); doc.noteIndex = index; doc.noteOrder = new MidiNoteOrder(); doc.noteSet = new Set(doc.notes);
  for (const track of doc.tracks) {
    track.endEvent = track.events.find(e => e.data[0] === 255 && e.data[1] === 47);
    track.nextOrder = track.events.reduce((max, e) => Math.max(max, e.order + 1), 0);
  }
  const replacements = new Map();
  for (const note of doc.notes) {
    const observe = event => {
      const data = new Proxy(event.data, { set(target, key, value) { updateObservedIndexes(doc, note, () => { target[key] = value; }); return true; } });
      event.data = data;
      const wrapped = new Proxy(event, { set(target, key, value) { updateObservedIndexes(doc, note, () => { target[key] = value; }); return true; } });
      replacements.set(event, wrapped); return wrapped;
    };
    note.on = observe(note.on); note.off = observe(note.off); index.add(note); doc.noteOrder.add(note);
  }
  for (const track of doc.tracks) track.events = track.events.map(e => replacements.get(e) || e);
  return index;
}
export function observeInsertedMidiNote(doc, note) {
  const index = doc.noteIndex;
  const observe = event => {
    event.data = new Proxy(event.data, { set(target, key, value) { updateObservedIndexes(doc, note, () => { target[key] = value; }); return true; } });
    return new Proxy(event, { set(target, key, value) { updateObservedIndexes(doc, note, () => { target[key] = value; }); return true; } });
  };
  note.on = observe(note.on); note.off = observe(note.off);
  doc.noteSet.add(note);
  const profile = globalThis.__midiScoreProfile;
  if (Array.isArray(profile)) {
    let start = performance.now(); index.add(note); profile.push({ stage: 'intervalIndex', ms: performance.now() - start });
    start = performance.now(); doc.noteOrder.add(note); profile.push({ stage: 'orderedIndex', ms: performance.now() - start });
  } else { index.add(note); doc.noteOrder.add(note); }
}
