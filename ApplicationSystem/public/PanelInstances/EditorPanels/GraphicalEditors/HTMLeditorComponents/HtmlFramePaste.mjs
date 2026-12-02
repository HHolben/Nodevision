// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFramePaste.mjs
// This module converts a verified single-node plain-text paste into a canonical text transaction.

import { isCanonicalHtmlText } from './HtmlCanonicalText.mjs';

export function installHtmlFramePaste({ surface, commit, reject, unsupported }) {
  const root = surface.root();
  let composing = false;
  function paste(event) {
    if (event.defaultPrevented) return;
    if (!event.cancelable) {
      reject(new Error('This paste could not be safely cancelled. Visible changes are uncommitted.'));
      return;
    }
    event.preventDefault();
    try {
      if (composing || event.isComposing) throw Error('Paste during composition is not supported.');
      const clipboard = event.clipboardData;
      if (!event.isTrusted || !clipboard || !Array.from(clipboard.types || []).includes('text/plain')) throw Error('A plain-text clipboard is required.');
      const text = clipboard.getData('text/plain');
      if (!text || /[\u0000\r\n\u2028\u2029]/.test(text)) throw Error('Empty, multiline and null-containing paste are not supported.');
      const selection = root.ownerDocument.defaultView.getSelection();
      if (!selection || selection.rangeCount !== 1) throw Error('Select text within one editable text node.');
      const range = selection.getRangeAt(0), node = range.startContainer;
      const start = range.startOffset, end = range.endOffset;
      if (node?.nodeType !== 3 || range.endContainer !== node || !root.contains(node) ||
          node.parentElement?.closest('[contenteditable="false"]') || !Number.isInteger(start) || !Number.isInteger(end) ||
          start < 0 || end < start || end > node.data.length) throw Error('Select text within one editable text node.');
      const value = node.data.slice(0, start) + text + node.data.slice(end);
      if (!isCanonicalHtmlText(value)) throw Error('The selection would split an invalid or incomplete Unicode character.');
      commit(node, value);
      try {
        const caret = root.ownerDocument.createRange();
        caret.setStart(node, start + text.length); caret.collapse(true);
        selection.removeAllRanges(); selection.addRange(caret);
      } catch { /* The text remains committed when caret restoration is unavailable. */ }
    } catch (error) { unsupported(new Error(`Paste was not applied; clipboard content is unchanged. ${error.message}`)); }
  }
  surface.listen(root, 'paste', paste);
  surface.listen(root, 'compositionstart', () => { composing = true; });
  surface.listen(root, 'compositionend', () => { composing = false; });
}
