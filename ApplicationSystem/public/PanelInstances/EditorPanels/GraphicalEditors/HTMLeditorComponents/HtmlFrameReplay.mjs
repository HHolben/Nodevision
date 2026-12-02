// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameReplay.mjs
// This module replays the isolated editor's existing and structural history against current canonical identities.

export function replayHtmlFrameEntry(entry, direction, { source, projectionOps, setText, setTitle, setAttribute, setStyleRaw, getStyle, getSelection }) {
  const value = direction === 'undo' ? entry.before : entry.after;
  const expected = direction === 'undo' ? entry.after : entry.before;
  if (entry.type === 'structure' || entry.type === 'move') return projectionOps.replay(entry, direction);
  if (entry.type === 'reorder') {
    const node = source.canonical.projectionForId(entry.id);
    const anchor = value === null ? null : source.canonical.projectionForId(value);
    if (!node || (value !== null && !anchor)) throw new Error('The HTML history target is unavailable in the projection.');
    return projectionOps.reorder(node, anchor, false, expected);
  }
  const node = source.canonical.projectionForId ? source.canonical.projectionForId(entry.id) : entry.node;
  if (!node) throw new Error('The HTML history target is unavailable in the projection.');
  const current = entry.type === 'text' ? node.data : entry.name === 'style' ? getStyle(node) :
    ['src', 'srcset', 'width', 'height'].includes(entry.name) ? source.canonical.inspect(entry.id).attributes.find(attribute => attribute.name === entry.name)?.value ?? null : node.getAttribute(entry.name || 'title');
  if (current !== expected) throw new Error('The HTML history target has changed.');
  if (entry.type === 'text') setText(node, value, false);
  else if (entry.type === 'attribute' && entry.name === 'style') setStyleRaw(node, value);
  else if (entry.type === 'attribute') setAttribute(node, entry.name, value, false);
  else setTitle(node, value, false);
  const selection = direction === 'undo' ? entry.beforeSelection : entry.afterSelection;
  if (selection) { try { getSelection?.()?.restore(selection); } catch {} }
}
