// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameHistory.mjs
// This module bounds the isolated session's reversible canonical text and title operations.

export function createHtmlFrameHistory(replay, { maxEntries = 100, maxBytes = 2 * 1024 * 1024, now = Date.now } = {}) {
  const undo = [], redo = [];
  let disposed = false;
  const bookmarkSize = bookmark => 8 * ((bookmark?.element?.length || 0) + (bookmark?.range?.start?.length || 0) + (bookmark?.range?.end?.length || 0));
  const placementSize = value => value && typeof value === 'object' ? 2 * ((value.parentId?.length || 0) + (value.beforeId?.length || 0)) : 0;
  const size = entry => 128 + 2 * ((entry.before?.length || 0) + (entry.after?.length || 0)) +
    bookmarkSize(entry.beforeSelection) + bookmarkSize(entry.afterSelection) +
    placementSize(entry.before) + placementSize(entry.after) + placementSize(entry.position) + 2 * ((entry.id?.length || 0) + (entry.token?.id?.length || 0)) +
    (Number.isSafeInteger(entry.retainedBytes) && entry.retainedBytes > 0 ? entry.retainedBytes : 0);
  const bytes = () => [...undo, ...redo].reduce((sum, entry) => sum + size(entry), 0);
  function clear() { undo.length = 0; redo.length = 0; }
  function record(entry) {
    if (disposed) throw new Error('The HTML history is disposed.');
    if (entry.before === entry.after) return true;
    redo.length = 0;
    const previous = undo.at(-1), time = now();
    const sameCaret = previous?.afterSelection?.range && entry.beforeSelection?.range &&
      JSON.stringify(previous.afterSelection.range) === JSON.stringify(entry.beforeSelection.range);
    if (entry.group && previous?.group === entry.group && (entry.id ? previous.id === entry.id : previous.node === entry.node) &&
        previous.after === entry.before && sameCaret && time - previous.time >= 0 && time - previous.time <= 750) {
      entry = { ...previous, after: entry.after, afterSelection: entry.afterSelection, time };
      undo.pop();
    } else entry = { ...entry, time };
    if (size(entry) > maxBytes) { clear(); return false; }
    undo.push(entry);
    while (undo.length > maxEntries || bytes() > maxBytes) undo.shift();
    return true;
  }
  function move(from, to, direction) {
    if (disposed || !from.length) return false;
    const entry = from.at(-1);
    replay(entry, direction);
    from.pop(); entry.group = null; to.push(entry);
    return true;
  }
  return Object.freeze({ record, clear,
    boundary() { if (undo.length) undo[undo.length - 1].group = null; },
    undo: () => move(undo, redo, 'undo'), redo: () => move(redo, undo, 'redo'),
    canUndo: () => !disposed && undo.length > 0, canRedo: () => !disposed && redo.length > 0,
    inspect: () => ({ undoEntries: undo.length, redoEntries: redo.length, retainedBytes: bytes(), maxEntries, maxBytes }),
    dispose() { if (!disposed) { disposed = true; clear(); } }
  });
}
