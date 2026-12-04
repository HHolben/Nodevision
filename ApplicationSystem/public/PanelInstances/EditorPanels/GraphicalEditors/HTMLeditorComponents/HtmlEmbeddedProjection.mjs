// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEmbeddedProjection.mjs
// This module retains active embedded and custom-element subtrees outside the live editor and restores them in detached save output.

import { randomId } from '../../../../utils/randomId.mjs';

const placeholderKind = Symbol('html embedded placeholder');
export const htmlEmbeddedPlaceholderKind = element => element?.[placeholderKind] || null;
export function markHtmlEmbeddedPlaceholder(element, kind) { element[placeholderKind] = kind; return element; }

export function createHtmlEmbeddedProjection(owner) {
  const attribute = `data-nv-embedded-${randomId(owner.defaultView.crypto)}`;
  const originals = new Map();
  let nextId = 0;
  let disposed = false;

  function assertLive() {
    if (disposed) throw new Error('Embedded document projection is disposed.');
  }

  function reset() {
    assertLive();
    originals.clear();
  }

  function project(node) {
    assertLive();
    if (node.nodeType !== 1) return null;
    const custom = node.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
      (node.localName.includes('-') || node.getAttribute('is') !== null);
    if (!custom && !['object', 'embed'].includes(node.localName)) return null;
    const id = String(++nextId);
    originals.set(id, node.cloneNode(true));
    const placeholder = owner.createElement('span');
    placeholder[placeholderKind] = node.localName;
    placeholder.setAttribute(attribute, id);
    placeholder.setAttribute('contenteditable', 'false');
    placeholder.setAttribute('role', 'note');
    placeholder.textContent = custom ? `[Custom ${node.localName} content is inactive in the editor]` : `[Embedded ${node.localName} content is inactive in the editor]`;
    return placeholder;
  }

  function restore(root) {
    assertLive();
    for (const placeholder of root.querySelectorAll(`[${attribute}]`)) {
      const original = originals.get(placeholder.getAttribute(attribute));
      if (!original) throw new Error('Embedded document projection is stale or invalid.');
      placeholder.replaceWith(original.cloneNode(true));
    }
  }

  return Object.freeze({ project, restore, reset, isPrivateAttribute: name => name === attribute,
    dispose() { if (!disposed) { disposed = true; originals.clear(); } } });
}
