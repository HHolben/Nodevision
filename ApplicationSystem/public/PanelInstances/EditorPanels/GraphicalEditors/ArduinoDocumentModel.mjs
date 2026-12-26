// In-memory authoritative source and history for all views of one Arduino document.
// Callers must supply the version they observed; a stale view may never overwrite another view.
export function createArduinoDocumentModel(initialText, { historyLimit = 100 } = {}) {
  if (typeof initialText !== 'string') throw Error('Arduino source must be text.');
  let text = initialText, savedText = initialText, version = 0;
  const undoStack = [], redoStack = [], listeners = new Set();
  const snapshot = () => Object.freeze({ text, version, dirty:text !== savedText, canUndo:undoStack.length > 0, canRedo:redoStack.length > 0 });
  function emit(origin) { const value = snapshot(); for (const listener of [...listeners]) listener(value, origin); }
  function verify(expected) { if (expected !== version) throw Error('The Arduino document changed in another editor. Review the current source and retry.'); }
  function change(next, expected, origin) {
    verify(expected);
    if (typeof next !== 'string') throw Error('Arduino source must be text.');
    if (next === text) return false;
    undoStack.push(text); if (undoStack.length > historyLimit) undoStack.shift();
    redoStack.length = 0; text = next; version++; emit(origin); return true;
  }
  function travel(stack, inverse, expected, origin) {
    verify(expected); if (!stack.length) return false;
    inverse.push(text); text = stack.pop(); version++; emit(origin); return true;
  }
  return Object.freeze({ snapshot, change,
    undo(expected, origin) { return travel(undoStack, redoStack, expected, origin); },
    redo(expected, origin) { return travel(redoStack, undoStack, expected, origin); },
    saved(snapshotText) { if (typeof snapshotText !== 'string') throw Error('Invalid saved snapshot.'); savedText = snapshotText; emit(null); },
    reload(next, expected) {
      verify(expected); if (typeof next !== 'string') throw Error('Arduino source must be text.');
      text = savedText = next; undoStack.length = redoStack.length = 0; version++; emit(null);
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  });
}
