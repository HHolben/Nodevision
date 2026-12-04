// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreCopyTree.mjs
// Inspect and rewrite score-copy references without browser parsing or resource loads.

import { parse } from '../../../../vendor/html-canonical-parser/parse5.mjs';

export function scoreCopyTree(html) {
  const source = String(html ?? ''), nodes = [], pending = [parse(source, { sourceCodeLocationInfo: true })], changes = [];
  while (pending.length) {
    const node = pending.pop();
    if (node.tagName) nodes.push(node);
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
  }
  const attribute = (node, name) => node.attrs?.find(item => item.name === name && !item.prefix && !item.namespace);
  const text = node => (node.childNodes || []).map(child => child.value || '').join('');
  function setAttribute(node, name, value) {
    const entry = attribute(node, name), location = node.sourceCodeLocation?.attrs?.[name];
    if (!entry || !location) throw new Error(`Cannot safely rewrite ${name} in this document.`);
    if (entry.value === value) return;
    const escaped = String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
    changes.push({ start: location.startOffset, end: location.endOffset, value: `${name}="${escaped}"` });
    entry.value = value;
  }
  function setText(node, value) {
    const location = node.sourceCodeLocation;
    if (!location?.startTag || !location?.endTag) throw new Error('Cannot safely rewrite an unclosed score runtime script.');
    changes.push({ start: location.startTag.endOffset, end: location.endTag.startOffset, value });
  }
  function serialize() {
    let result = source;
    for (const change of changes.sort((a, b) => b.start - a.start)) result = result.slice(0, change.start) + change.value + result.slice(change.end);
    return result;
  }
  return { nodes, attribute, text, setAttribute, setText, serialize };
}
