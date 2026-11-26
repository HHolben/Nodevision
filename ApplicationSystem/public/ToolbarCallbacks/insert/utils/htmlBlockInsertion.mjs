// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/utils/htmlBlockInsertion.mjs
// Inserts a block at an owned HTML editor selection, splitting a single text block without duplicating element identities.
const TEXT_BLOCK = 'p,h1,h2,h3,h4,h5,h6';
const FLOW_CONTAINER = 'div,section,article,blockquote,li,td,th,main,aside,header,footer';

function elementFor(node) {
  return node.nodeType === 1 ? node : node.parentElement;
}

function enclosingTextBlock(root, node) {
  const block = elementFor(node)?.closest(TEXT_BLOCK);
  return block && root.contains(block) ? block : null;
}

// Splits create new fragments. Keep reference targets only on the original side.
function removeFragmentIdentities(fragment, retained) {
  const identities = new Set();
  for (const element of [retained, ...retained.querySelectorAll('*')]) {
    for (const attribute of [...element.attributes]) {
      if (attribute.name === 'id' || attribute.name.startsWith('data-nv-origin-')) {
        identities.add(`${attribute.name}=${attribute.value}`);
      }
    }
  }
  for (const element of fragment.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (identities.has(`${attribute.name}=${attribute.value}`)) element.removeAttribute(attribute.name);
    }
  }
}

function isSupportedRange(root, range) {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
  const noneditable = node => {
    const ancestor = elementFor(node)?.closest('[contenteditable="false"]');
    return ancestor && root.contains(ancestor);
  };
  if (noneditable(range.startContainer) || noneditable(range.endContainer)) return false;
  const start = enclosingTextBlock(root, range.startContainer);
  const end = enclosingTextBlock(root, range.endContainer);
  if (start !== end) return false;
  if (start) return !start.querySelector('input,textarea,select,button,canvas,iframe,video,audio,[contenteditable="false"]');
  const container = elementFor(range.commonAncestorContainer);
  return range.collapsed && (container === root || container?.matches(FLOW_CONTAINER));
}

function insertAtRange(root, range, tagName, text) {
  const doc = root.ownerDocument;
  const block = enclosingTextBlock(root, range.startContainer);
  const inserted = doc.createElement(tagName);
  inserted.textContent = text;
  if (!block) {
    range.deleteContents();
    range.insertNode(inserted);
  } else {
    const beforeRange = doc.createRange();
    beforeRange.selectNodeContents(block);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const afterRange = doc.createRange();
    afterRange.selectNodeContents(block);
    afterRange.setStart(range.endContainer, range.endOffset);
    const before = beforeRange.cloneContents();
    const after = afterRange.cloneContents();
    const hasContent = fragment => fragment.textContent.length > 0 || fragment.querySelector('img,br,hr,input,svg,canvas');
    const hasBefore = hasContent(before), hasAfter = hasContent(after);
    const first = block.cloneNode(false);
    const last = block.cloneNode(false);
    first.appendChild(before);
    last.appendChild(after);
    if (hasBefore) removeFragmentIdentities(last, first);
    const clearIdentity = element => {
      element.removeAttribute('id');
      for (const attribute of [...element.attributes]) {
        if (attribute.name.startsWith('data-nv-origin-')) element.removeAttribute(attribute.name);
      }
    };
    if (hasBefore) clearIdentity(last);
    for (const element of [first, last, ...first.querySelectorAll('*'), ...last.querySelectorAll('*')]) {
      element.classList.remove('nv-html-text-style-target');
      if (!element.className) element.removeAttribute('class');
    }
    const nodes = [];
    if (hasBefore || (!hasAfter && block.id)) nodes.push(first);
    nodes.push(inserted);
    if (hasAfter) nodes.push(last);
    block.replaceWith(...nodes);
  }
  const caret = doc.createRange();
  caret.selectNodeContents(inserted);
  caret.collapse(false);
  const selection = doc.defaultView.getSelection();
  root.focus();
  selection.removeAllRanges();
  selection.addRange(caret);
  root.__nvHtmlEditorContext.selection.capture();
  return true;
}

export function insertHtmlBlock(root, tagName, defaultText) {
  const context = root?.__nvHtmlEditorContext;
  if (!root?.isConnected || !window.activeCell?.contains(root) || window.__nvActiveHtmlEditorContext !== context || !context?.transactions || !context.selection) return false;
  const stored = context.selection.getRange();
  if (!stored) return false;
  const selection = root.ownerDocument.defaultView.getSelection();
  const native = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  const range = native && root.contains(native.startContainer) && root.contains(native.endContainer)
    ? native : stored;
  if (!range || !isSupportedRange(root, range)) return false;
  const text = range.toString() || defaultText;
  if (native && root.contains(native.startContainer) && root.contains(native.endContainer)) {
    context.selection.capture();
  }
  if (!context.selection.restore()) return false;
  return context.transactions.run(`Insert ${tagName}`, () => insertAtRange(root, range, tagName, text));
}
