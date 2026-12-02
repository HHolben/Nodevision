// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameProjection.mjs
// This module rebuilds the frame from canonical content and coordinates checked sibling reordering.

import { createHtmlFrameStructure } from './HtmlFrameStructure.mjs';

export function createHtmlFrameProjection(hooks) {
  function ready() {
    hooks.current();
    if (hooks.state !== 'open' || !hooks.prepared || !hooks.source) throw new Error('The canonical projection cannot be rebuilt.');
    if (hooks.native?.pending) throw new Error('A native editing operation is still in progress.');
  }
  function build(content) {
    hooks.source.load(content, hooks.prepared);
    const result = hooks.readProjection();
    hooks.observer?.takeRecords(); hooks.native?.clear();
    return result;
  }
  function select(id) {
    try {
      const selection = hooks.selection(), node = hooks.source.canonical.projectionForId(id);
      selection?.clear?.();
      if (node?.nodeType === 1) selection?.selectElement?.(node);
    } catch { /* Selection is best effort and cannot roll back a committed edit. */ }
  }
  function rebuild() {
    ready();
    let selection = null;
    try { hooks.snapshot(); selection = hooks.bookmark(); } catch { hooks.selection()?.clear?.(); }
    hooks.history.boundary();
    try {
      hooks.install(build(hooks.content()));
      if (selection) { try { hooks.selection()?.restore(selection); } catch {} }
    } catch (error) {
      hooks.observer?.takeRecords(); hooks.native?.clear(); hooks.reject(error); throw error;
    }
  }
  function reorder(node, before, record = true, expected = undefined) {
    ready(); hooks.snapshot();
    const root = hooks.root(), canonical = hooks.source.canonical;
    if (!node || node.nodeType !== 1 || node === root || !root.contains(node) ||
        (before && (before === node || before.parentNode !== node.parentNode))) {
      throw new Error('A projected element and sibling anchor in this editor are required.');
    }
    const id = canonical.idForProjection(node), beforeId = before ? canonical.idForProjection(before) : null;
    if (!id || (before && !beforeId)) throw new Error('The reorder target has no canonical source association.');
    const position = canonical.placement(id);
    if (canonical.idForProjection(node.parentNode) !== position.parentId) throw new Error('The reorder parent has no canonical source association.');
    const preimage = expected === undefined ? position.beforeId : expected;
    let attempted = false, projection;
    try {
      const changed = canonical.transact({ type: 'reorder', id, expected: preimage, value: beforeId }, value => {
        attempted = true; projection = build(value);
      }, hooks.validate);
      if (!changed) return false;
    } catch (error) {
      if (attempted) {
        try { hooks.install(build(hooks.content())); select(id); }
        catch (recoveryError) { hooks.reject(recoveryError); }
      }
      throw error;
    }
    hooks.install(projection);
    hooks.recordMove({ id, before: position.beforeId, after: beforeId, record });
    select(id);
    return true;
  }
  return { rebuild, reorder, ...createHtmlFrameStructure(hooks, { ready, build, select }) };
}
