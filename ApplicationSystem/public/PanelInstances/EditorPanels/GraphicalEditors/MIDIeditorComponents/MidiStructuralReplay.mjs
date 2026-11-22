// Return score splices in an order that preserves indices as each is applied.
// The canonical transaction has already been applied as one atomic operation.
export function structuralReplaySplices(replay, order, track) {
  const states = replay?.to;
  if (!states?.length || states.length !== replay.from.length || !order.count(track)) return null;
  const deleted = states[0].onDeleted;
  for (let i = 0; i < states.length; i += 1) {
    const before = replay.from[i], after = states[i];
    if (after.note.track !== track || after.onDeleted !== deleted || after.offDeleted !== deleted ||
        before.onDeleted === deleted || before.offDeleted !== before.onDeleted ||
        before.onTick !== after.onTick || before.offTick !== after.offTick) return null;
  }
  const ranked = states.map(state => ({ note: state.note, rank: deleted ? order.insertionRank(state.note) : order.rank(state.note) }));
  if (ranked.some(item => item.rank < 0)) return null;
  ranked.sort((a,b) => a.rank-b.rank || a.note.on.tick-b.note.on.tick || a.note.on.order-b.note.on.order || a.note.id-b.note.id);
  const runs = [];
  for (let i = 0; i < ranked.length; i += 1) {
    const item = ranked[i], last = runs.at(-1);
    if (deleted) {
      if (last && last.finalRank === item.rank) last.removed += 1;
      else runs.push({ at: item.rank + i, finalRank: item.rank, removed: 1, inserted: [] });
    } else if (last && item.rank === last.at + last.inserted.length) {
      last.inserted.push(item.note);
    } else runs.push({ at: item.rank, removed: 0, inserted: [item.note] });
  }
  return deleted ? runs.reverse() : runs;
}
