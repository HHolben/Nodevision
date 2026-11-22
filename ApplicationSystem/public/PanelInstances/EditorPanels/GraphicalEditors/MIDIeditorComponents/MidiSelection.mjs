// Resolve a canonical selection against the current, possibly reordered view.
export function resolveMidiSelection(snapshot, entries) {
  const ids = new Set(snapshot?.ids || []);
  let index = entries.findIndex(entry => entry.note.id === snapshot?.primary && ids.has(entry.note.id));
  if (index < 0) {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (ids.has(entries[i].note.id)) { index = i; break; }
    }
  }
  return { ids, index, primary: index < 0 ? (snapshot?.primary ?? null) : entries[index].note.id, anchor: snapshot?.anchor ?? null };
}
