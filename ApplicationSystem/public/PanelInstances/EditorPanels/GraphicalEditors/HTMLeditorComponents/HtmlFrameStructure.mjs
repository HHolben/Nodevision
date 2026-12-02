// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameStructure.mjs
// This module routes structural frame controls and history through checked canonical transactions.

export function createHtmlFrameStructure(hooks, { ready, build, select }) {
  function projectionId(node, allowRoot = false) {
    const root = hooks.root();
    if (!node || (!allowRoot && node === root) || !root.contains(node)) throw new Error('The structural target is not in this editor.');
    const id = hooks.source.canonical.idForProjection(node);
    if (!id) throw new Error('The structural target has no canonical source association.');
    return id;
  }
  function run(operation, entry, record, selectedId) {
    let attempted = false, projection;
    try {
      const changed = hooks.withOperation(operation, () =>
        hooks.source.canonical.transact(operation, value => { attempted = true; projection = build(value); }, hooks.validate));
      if (!changed) return false;
    } catch (error) {
      if (attempted) {
        try { hooks.install(build(hooks.content())); select(selectedId); }
        catch (recoveryError) { hooks.reject(recoveryError); }
      }
      throw error;
    }
    hooks.install(projection); hooks.recordStructure(entry, record); select(selectedId);
    return true;
  }
  function remove(node) {
    ready(); hooks.snapshot();
    const canonical = hooks.source.canonical, id = projectionId(node), position = canonical.placement(id);
    if (projectionId(node.parentNode, true) !== position.parentId) throw new Error('The structural parent association is invalid.');
    const token = canonical.prepareStructure({ type: 'delete', id });
    const entry = { type: 'structure', token, position, before: 1, after: 0, retainedBytes: token.retainedBytes };
    return run({ type: 'detach', token, expected: position }, entry, true, position.parentId);
  }
  function inspect(node) {
    ready(); hooks.snapshot();
    const result = hooks.source.canonical.inspect(projectionId(node));
    return { ...result, editable: result.localName === node.localName && !node.closest?.('[contenteditable="false"]') };
  }
  function duplicate(node) {
    ready(); hooks.snapshot();
    const canonical = hooks.source.canonical, id = projectionId(node), position = canonical.placement(id);
    if (projectionId(node.parentNode, true) !== position.parentId) throw new Error('The structural parent association is invalid.');
    const token = canonical.prepareStructure({ type: 'duplicate', id });
    const entry = { type: 'structure', token, position, before: 0, after: 1, retainedBytes: token.retainedBytes };
    return run({ type: 'attach', token, ...position }, entry, true, token.id);
  }
  function insert(parent, kind, value, before = null) {
    ready(); hooks.snapshot();
    const canonical = hooks.source.canonical, parentId = projectionId(parent, true);
    const beforeId = before ? projectionId(before) : null;
    if (before && before.parentNode !== parent) throw new Error('The insertion anchor is not a child of the selected parent.');
    const token = canonical.prepareStructure(kind === 'text' ? { type: 'insert-text', value } : { type: 'insert-element', name: value });
    const position = { parentId, beforeId };
    const entry = { type: 'structure', token, position, before: 0, after: 1, retainedBytes: token.retainedBytes };
    return run({ type: 'attach', token, ...position }, entry, true, token.id);
  }
  function move(node, parent, before = null, record = true, expected = undefined) {
    ready(); hooks.snapshot();
    const canonical = hooks.source.canonical, id = projectionId(node), parentId = projectionId(parent, true);
    const beforeId = before ? projectionId(before) : null;
    if (before && before.parentNode !== parent) throw new Error('The move anchor is not a child of the selected parent.');
    const prior = canonical.placement(id), next = { parentId, beforeId };
    if (projectionId(node.parentNode, true) !== prior.parentId) throw new Error('The structural parent association is invalid.');
    const entry = { type: 'move', id, before: prior, after: next };
    return run({ type: 'move', id, expected: expected || prior, ...next }, entry, record, id);
  }
  function replay(entry, direction) {
    ready(); hooks.snapshot();
    const value = direction === 'undo' ? entry.before : entry.after;
    if (entry.type === 'structure') {
      const operation = value ? { type: 'attach', token: entry.token, ...entry.position } :
        { type: 'detach', token: entry.token, expected: entry.position };
      return run(operation, entry, false, value ? entry.token.id : entry.position.parentId);
    }
    const expected = direction === 'undo' ? entry.after : entry.before;
    return run({ type: 'move', id: entry.id, expected, ...value }, entry, false, entry.id);
  }
  return { remove, duplicate, insert, move, replay, inspect };
}
