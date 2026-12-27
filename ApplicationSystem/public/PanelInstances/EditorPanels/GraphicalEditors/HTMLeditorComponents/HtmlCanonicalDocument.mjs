// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlCanonicalDocument.mjs
// This module owns an inert parsed document and coordinates narrow, reversible edits with its projection.

import { createHtmlCanonicalStructure } from './HtmlCanonicalStructure.mjs';
import { isCanonicalHtmlText } from './HtmlCanonicalText.mjs';

export function createHtmlCanonicalDocument(document, serialize, prefix) {
  const ids = new WeakMap(), nodes = new Map(), templateHosts = new WeakMap(), views = new Map();
  let projected = new WeakMap();
  let next = 0, disposed = false;
  function live() { if (disposed) throw new Error('The canonical document is disposed.'); }
  function identify(node) {
    if (!ids.has(node)) ids.set(node, `${prefix}:${++next}`);
    const id = ids.get(node); nodes.set(id, node); return id;
  }
  function forget(node) { const id = ids.get(node); if (nodes.get(id) === node) nodes.delete(id); }
  const pending = [document];
  while (pending.length) {
    const node = pending.pop();
    identify(node);
    for (const child of node.childNodes || []) pending.push(child);
    if (node.content) { templateHosts.set(node.content, node); pending.push(node.content); }
  }
  let serialized = serialize(document);
  function sameAttributes(authored, view) {
    if (!authored.attributes || !view.attributes) return true;
    const describe = attributes => [...attributes].map(attribute =>
      JSON.stringify([attribute.namespaceURI || null, attribute.localName || attribute.name, attribute.value])).sort();
    const left = describe(authored.attributes), right = describe(view.attributes);
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }
  function bindTree(source, projection) {
    const pairs = [[source, projection]];
    while (pairs.length) {
      const [authored, view] = pairs.pop();
      if (authored.nodeType !== view.nodeType || (authored.nodeType === 1 && authored.localName !== view.localName) ||
          (authored.namespaceURI && authored.namespaceURI !== view.namespaceURI) || !sameAttributes(authored, view) ||
          ([3, 8].includes(authored.nodeType) && authored.data !== view.data) || Boolean(authored.content) !== Boolean(view.content)) {
        throw new Error('The HTML projection differs from its canonical source.');
      }
      const id = identify(authored);
      projected.set(view, id); views.set(id, view);
      const sourceChildren = authored.childNodes || [], projectionChildren = view.childNodes || [];
      if (sourceChildren.length !== projectionChildren.length) throw new Error('The HTML projection cannot be associated with its source.');
      for (let i = 0; i < sourceChildren.length; i++) pairs.push([sourceChildren[i], projectionChildren[i]]);
      if (authored.content && view.content) pairs.push([authored.content, view.content]);
    }
  }
  function associateReplacement(original, replacement) {
    const id = projected.get(original);
    if (!id) throw new Error('The HTML projection has no source association.');
    projected.set(replacement, id);
    views.set(id, replacement);
  }
  function associateNode(source, view) {
    live();
    const id = ids.get(source);
    if (!id) throw new Error('The HTML projection has no canonical source.');
    projected.set(view, id); views.set(id, view);
  }
  function target(id) {
    live();
    const node = nodes.get(id);
    let ancestor = node;
    while (ancestor && ancestor !== document) ancestor = ancestor.parentNode || templateHosts.get(ancestor);
    if (ancestor !== document) throw new Error('The canonical node reference is stale.');
    return node;
  }
  function placement(id) {
    const node = target(id), parent = node.parentNode;
    if (!parent) throw new Error('The canonical node cannot be reordered.');
    const siblings = parent.childNodes, index = Array.prototype.indexOf.call(siblings, node);
    if (index < 0) throw new Error('The canonical node has an invalid parent.');
    return { parentId: identify(parent), beforeId: siblings[index + 1] ? identify(siblings[index + 1]) : null };
  }
  const structure = createHtmlCanonicalStructure({ document, target, identify, forget, placement, templateHosts });
  function transact(operation, synchronize, validate = () => {}) {
    live();
    const structural = structure.plan(operation);
    if (structural) {
      if (!structural.changed) return false;
      let applied = false;
      try {
        structural.apply(); applied = true;
        const next = serialize(document);
        validate(next); synchronize(next); serialized = next;
      } catch (error) { if (applied) structural.rollback(); throw error; }
      return true;
    }
    const node = target(operation.id);
    let before, write;
    if (operation.type === 'text' && node.nodeType === 3 && isCanonicalHtmlText(operation.value)) {
      before = node.data; write = value => { node.data = value; };
    } else if ((operation.type === 'title' || (operation.type === 'attribute' && (['aria-label', 'alt', 'style', 'id', 'data-nv-iot-widget', 'data-nv-iot-true', 'data-nv-iot-false', 'data-nv-iot-interval'].includes(operation.name) ||
        (node.localName === 'img' && ['src', 'srcset', 'width', 'height'].includes(operation.name)) || (node.localName === 'input' && (operation.name==='type' && ['number','range'].includes(operation.value) || ['min','max','step','value'].includes(operation.name) && /^(?:0|[1-9][0-9]{0,9})$/.test(operation.value || '')))))) &&
        node.nodeType === 1 && (operation.value === null || isCanonicalHtmlText(operation.value))) {
      const name = operation.type === 'title' ? 'title' : operation.name;
      before = node.getAttribute(name);
      write = value => value === null ? node.removeAttribute(name) : node.setAttribute(name, value);
    } else if (operation.type === 'reorder' && node.nodeType === 1 && (operation.value === null || typeof operation.value === 'string')) {
      const position = placement(operation.id), parent = target(position.parentId);
      const anchor = operation.value === null ? null : target(operation.value);
      if (anchor === node || (anchor && anchor.parentNode !== parent) || typeof parent.insertBefore !== 'function') {
        throw new Error('The canonical reorder target is invalid.');
      }
      before = position.beforeId;
      write = value => parent.insertBefore(node, value === null ? null : target(value));
    } else throw new Error('Unsupported canonical editing operation.');
    if (operation.expected !== undefined && before !== operation.expected) throw new Error('The canonical editing preimage changed.');
    if (operation.type === 'reorder' && before === operation.value) return false;
    try {
      write(operation.value);
      const next = serialize(document);
      validate(next); synchronize(next); serialized = next;
    } catch (error) { write(before); throw error; }
    return before !== operation.value;
  }
  return Object.freeze({
    bindTree, associateReplacement, associateNode, placement,
    prepareStructure(operation) { live(); return structure.prepare(operation); },
    resetProjection() { live(); projected = new WeakMap(); views.clear(); },
    projectionForId(id) { target(id); return views.get(id) || null; },
    idForProjection(node) { live(); return projected.get(node) || null; },
    idForNode(node) { live(); return ids.get(node) || null; },
    inspect(id) {
      const node = target(id);
      return Object.freeze({ id, nodeType: node.nodeType, localName: node.localName, namespaceURI: node.namespaceURI,
        attributes: Object.freeze([...(node.attributes || [])].map(attribute => Object.freeze({ name: attribute.name, value: attribute.value }))) });
    },
    assertNode(id) { target(id); return true; },
    html() { live(); return serialized; }, transact,
    dispose() { disposed = true; nodes.clear(); views.clear(); }
  });
}
