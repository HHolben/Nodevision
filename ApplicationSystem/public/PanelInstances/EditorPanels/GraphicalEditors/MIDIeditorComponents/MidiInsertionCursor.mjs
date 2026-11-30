// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInsertionCursor.mjs
// This module resolves the graphical MIDI editor's transient insertion cursor against the document's ordered note index. It preserves track, channel, and exact timing without creating serialized MIDI events.
// Transient editing state. Never serialized as a MIDI event.
// Simultaneous onsets form one navigable group, independent of channel.
export function onsetGroup(doc, track, rank) {
  const order = doc.noteOrder, count = order.count(track);
  if (rank < 0 || rank >= count) return null;
  const note = order.range(track, rank, 1)[0], tick = note.on.tick;
  let start = rank, end = rank + 1;
  while (start > 0 && order.range(track, start - 1, 1)[0].on.tick === tick) start--;
  while (end < count && order.range(track, end, 1)[0].on.tick === tick) end++;
  return { start, end, tick };
}
export function moveOnsetBoundary(doc, track, rank, direction) {
  const count = doc.noteOrder.count(track); rank = Math.max(0, Math.min(count, rank));
  const group = onsetGroup(doc, track, direction < 0 ? rank - 1 : rank);
  return group ? (direction < 0 ? group.start : group.end) : rank;
}
export function insertionBoundary(doc, track, rank, channel = 0) {
  const order = doc.noteOrder, count = order.count(track);
  rank = Math.max(0, Math.min(count, rank));
  const left = rank ? order.range(track, rank - 1, 1)[0] : null;
  const right = order.range(track, rank, 1)[0] || null;
  const group = left && onsetGroup(doc, track, rank - 1);
  let endTick = null;
  if (group) for (const note of order.range(track, group.start, group.end - group.start)) endTick = Math.max(endTick ?? 0, note.off.tick);
  return { track: doc.tracks.indexOf(track), leftId: left?.id ?? null, rightId: right?.id ?? null,
    tick: endTick ?? right?.on.tick ?? 0, channel: (left || right) ? (left || right).on.data[0] & 15 : channel };
}
export function resolveInsertionBoundary(doc, cursor) {
  const track = doc.tracks[cursor?.track];
  if (!track) return null;
  const order = doc.noteOrder;
  const live = id => { const n = order.byId(id); return n?.track === track && order.rank(n) >= 0 ? n : null; };
  const right = live(cursor.rightId), left = live(cursor.leftId);
  const rank = right ? order.rank(right) : left ? order.rank(left) + 1
    : order.insertionRank({ track, id: -1, on: { tick: cursor.tick, order: -Infinity } });
  return { track, rank, left: rank ? order.range(track, rank - 1, 1)[0] : null, right: order.range(track, rank, 1)[0] || null };
}
export function cursorInsertion(doc, cursor) {
  const resolved = resolveInsertionBoundary(doc, cursor);
  if (!resolved) throw Error('No MIDI insertion position is available.');
  const { track, left, right } = resolved;
  if ((left && cursor.tick < left.off.tick) || (right && cursor.tick > right.on.tick)) throw Error('Choose a boundary outside overlapping notes.');
  if (left && right && ((left.on.data[0] & 15) !== (right.on.data[0] & 15) || left.off.tick > right.on.tick)) {
    throw Error('Choose a boundary outside overlapping notes and within one MIDI channel.');
  }
  return { reference: left || right, location: { track, tick: cursor.tick, channel: cursor.channel } };
}
