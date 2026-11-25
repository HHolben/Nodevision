// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInsertionCursor.mjs
// This module resolves the graphical MIDI editor's transient insertion cursor against the document's ordered note index. It preserves track, channel, and exact timing without creating serialized MIDI events.
// Transient editing state. Never serialized as a MIDI event.
export function insertionBoundary(doc, track, rank, channel = 0) {
  const order = doc.noteOrder, count = order.count(track);
  rank = Math.max(0, Math.min(count, rank));
  const left = rank ? order.range(track, rank - 1, 1)[0] : null;
  const right = order.range(track, rank, 1)[0] || null;
  return { track: doc.tracks.indexOf(track), leftId: left?.id ?? null, rightId: right?.id ?? null,
    tick: left?.off.tick ?? right?.on.tick ?? 0, channel: (left || right) ? (left || right).on.data[0] & 15 : channel };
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
