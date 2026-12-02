// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameNativeInput.mjs
// This module accepts only attributable single-text-node native edits and keeps other projection mutations uncommitted.

export function installHtmlFrameNativeInput({ surface, observer, beforeEdit, commit, reject, unsupported }) {
  const root = surface.root();
  let pending = null, records = [];
  const drain = () => { records.push(...(observer?.takeRecords() || [])); return records.splice(0); };
  function mutations(changes) {
    if (pending) records.push(...changes);
    else if (changes.length) reject(new Error('The editing projection changed outside an authorized edit.'));
  }
  function before(event) {
    if (pending) { reject(new Error('An earlier native edit did not finish.')); pending = null; }
    const type = event.inputType || '';
    const range = event.getTargetRanges?.()[0];
    const node = range?.startContainer;
    const start = range?.startOffset, end = range?.endOffset;
    const supported = event.isTrusted && !event.isComposing &&
      ['insertText', 'deleteContentBackward', 'deleteContentForward'].includes(type) &&
      event.getTargetRanges?.().length === 1 && node?.nodeType === 3 &&
      range.endContainer === node && root.contains(node) && !node.parentElement?.closest('[contenteditable="false"]') &&
      Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end >= start && end <= node.data.length &&
      (type === 'insertText' ? typeof event.data === 'string' : end > start);
    try {
      if (drain().length) throw new Error('The editing projection changed outside an authorized edit.');
      const selection = beforeEdit();
      if (!supported || !observer) {
        const error = new Error('This native editing operation is not yet supported in the isolated editor.');
        if (event.cancelable) { event.preventDefault(); unsupported(error); }
        else reject(error);
        return;
      }
      const replacement = type === 'insertText' ? event.data : '';
      pending = { node, before: node.data, selection, type,
        expected: node.data.slice(0, start) + replacement + node.data.slice(end) };
      const edit = pending;
      queueMicrotask(() => {
        if (pending !== edit || !event.defaultPrevented) return;
        const changes = drain(); pending = null;
        if (changes.length || node.data !== edit.before) reject(new Error('A cancelled native edit changed the projection.'));
      });
    } catch (error) {
      if (event.cancelable) event.preventDefault();
      reject(error);
    }
  }
  function input(event) {
    const changes = drain(), edit = pending;
    pending = null;
    if (!edit || !event.isTrusted || edit.node.data !== edit.expected || (edit.node.data !== edit.before && !changes.length) ||
        changes.some(change => change.type !== 'characterData' || change.target !== edit.node)) {
      reject(new Error('The native edit could not be safely synchronized. Your visible changes have not been saved.'));
      return;
    }
    try { commit(edit.node, edit.before, edit.selection, edit.type); } catch (error) { reject(error); }
  }
  surface.listen(root, 'beforeinput', before);
  surface.listen(root, 'input', input);
  return { mutations, get pending() { return Boolean(pending); }, clear() { records = []; pending = null; } };
}
