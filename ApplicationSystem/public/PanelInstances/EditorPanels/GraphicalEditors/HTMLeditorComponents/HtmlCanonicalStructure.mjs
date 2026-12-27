// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlCanonicalStructure.mjs
// This module prepares bounded subtree identities and checked structural mutations for a canonical document.

import { isCanonicalHtmlText } from './HtmlCanonicalText.mjs';

const insertable = new Set(['button', 'input', 'div', 'span', 'p', 'section', 'article', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'img']);
const noChildren = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
  'script', 'style', 'title', 'textarea', 'iframe', 'object', 'template', 'xmp', 'noembed', 'noframes', 'plaintext']);

export function createHtmlCanonicalStructure({ document, target, identify, forget, placement, templateHosts }) {
  const tokens = new WeakMap();
  function collect(root) {
    const nodes = [], pending = [root];
    let bytes = 0;
    while (pending.length) {
      const node = pending.pop();
      nodes.push(node); bytes += 512 + 2 * (node.data?.length || 0);
      for (const attr of node.attributes || []) bytes += 2 * (attr.name.length + attr.value.length) + 96;
      for (const child of node.childNodes || []) pending.push(child);
      if (node.content) { templateHosts.set(node.content, node); pending.push(node.content); }
    }
    return { nodes, bytes };
  }
  function prepare(operation) {
    let root, detached = false;
    if (operation.type === 'delete') root = target(operation.id);
    else if (operation.type === 'duplicate') {
      const source = target(operation.id);
      if (!source.parentNode || source.parentNode.nodeType === 9 ||
          (source.parentNode.localName === 'html' && ['head', 'body'].includes(source.localName))) throw new Error('The document shell cannot be duplicated.');
      root = source.cloneNode(true); detached = true;
    }
    else if (operation.type === 'insert-element' && insertable.has(operation.name)) {
      root = document.createElement(operation.name); detached = true;
    } else if (operation.type === 'insert-text' && operation.value && isCanonicalHtmlText(operation.value)) {
      root = document.createTextNode(operation.value); detached = true;
    } else throw new Error('Unsupported canonical subtree operation.');
    if (![1, 3].includes(root.nodeType)) throw new Error('Only elements and text nodes can be edited structurally.');
    if (!detached && (!root.parentNode || root.parentNode.nodeType === 9 ||
        (root.parentNode.localName === 'html' && ['head', 'body'].includes(root.localName)))) {
      throw new Error('The document shell cannot be deleted.');
    }
    const state = collect(root);
    try { for (const node of state.nodes) identify(node); }
    finally { if (detached) for (const node of state.nodes) forget(node); }
    const token = Object.freeze({ id: identify(root), retainedBytes: state.bytes });
    if (detached) forget(root);
    tokens.set(token, { root, nodes: state.nodes, attached: !detached });
    return token;
  }
  function validParent(parent) {
    if (parent.nodeType !== 1 || parent.namespaceURI !== 'http://www.w3.org/1999/xhtml' ||
        noChildren.has(parent.localName) || typeof parent.insertBefore !== 'function') {
      throw new Error('This canonical element cannot accept children.');
    }
  }
  function destination(parentId, beforeId) {
    const parent = target(parentId), anchor = beforeId === null ? null : target(beforeId);
    validParent(parent);
    if (anchor && anchor.parentNode !== parent) throw new Error('The canonical insertion anchor is invalid.');
    return { parent, anchor };
  }
  function equals(left, right) { return left?.parentId === right?.parentId && left?.beforeId === right?.beforeId; }
  function plan(operation) {
    if (operation.type === 'attach' || operation.type === 'detach') {
      const state = tokens.get(operation.token);
      if (!state) throw new Error('The canonical subtree token is invalid or belongs to another document.');
      const { root, nodes } = state;
      if (operation.type === 'detach') {
        if (!state.attached) throw new Error('The canonical subtree is already detached.');
        if (target(operation.token.id) !== root) throw new Error('The canonical subtree reference is stale.');
        const before = placement(operation.token.id);
        if (!equals(before, operation.expected)) throw new Error('The canonical structural preimage changed.');
        const { parent, anchor } = destination(before.parentId, before.beforeId);
        return { apply() { parent.removeChild(root); for (const node of nodes) forget(node); state.attached = false; },
          rollback() { parent.insertBefore(root, anchor); for (const node of nodes) identify(node); state.attached = true; }, changed: true };
      }
      if (state.attached || root.parentNode) throw new Error('The canonical subtree is already attached.');
      const { parent, anchor } = destination(operation.parentId, operation.beforeId);
      return { apply() { parent.insertBefore(root, anchor); for (const node of nodes) identify(node); state.attached = true; },
        rollback() { parent.removeChild(root); for (const node of nodes) forget(node); state.attached = false; }, changed: true };
    }
    if (operation.type !== 'move') return null;
    const root = target(operation.id), before = placement(operation.id);
    if (![1, 3].includes(root.nodeType) || !equals(before, operation.expected)) throw new Error('The canonical structural preimage changed.');
    if (root.nodeType === 1 && root.namespaceURI !== 'http://www.w3.org/1999/xhtml' &&
        !((root.namespaceURI === 'http://www.w3.org/2000/svg' && root.localName === 'svg') ||
          (root.namespaceURI === 'http://www.w3.org/1998/Math/MathML' && root.localName === 'math'))) {
      throw new Error('Moving nested foreign-namespace elements is not supported.');
    }
    if (root.parentNode.nodeType === 9 || (root.parentNode.localName === 'html' && ['head', 'body'].includes(root.localName))) {
      throw new Error('The document shell cannot be moved.');
    }
    const original = destination(before.parentId, before.beforeId), next = destination(operation.parentId, operation.beforeId);
    for (let ancestor = next.parent; ancestor; ancestor = ancestor.parentNode || templateHosts.get(ancestor)) {
      if (ancestor === root) throw new Error('A node cannot be moved into itself or its descendant.');
    }
    if (next.anchor === root) throw new Error('The canonical move anchor is invalid.');
    return { apply() { next.parent.insertBefore(root, next.anchor); }, rollback() { original.parent.insertBefore(root, original.anchor); },
      changed: !equals(before, { parentId: operation.parentId, beforeId: operation.beforeId }) };
  }
  return { prepare, plan };
}
