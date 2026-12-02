// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlControlledPolicy.mjs
// This module defines the isolated projection's conservative element, attribute and inline style policy.

import { indexCssSource } from '/PanelInstances/Common/HtmlProperties/CssSourceIndex.mjs';

const html = 'http://www.w3.org/1999/xhtml';
const elements = new Set(('a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i ins kbd li main mark nav ol p pre q rp rt ruby s samp section small span strong sub summary sup table tbody td tfoot th thead time tr u ul var wbr').split(' '));
const attributes = new Set(['id', 'class', 'title', 'alt', 'lang', 'dir', 'role', 'aria-label', 'data-layer-name', 'colspan', 'rowspan', 'scope']);
const styles = { 'font-weight': new Set(['normal', 'bold']), 'text-align': new Set(['left', 'right', 'center', 'justify']) };

export function controlledElement(node) { return node.namespaceURI === html && elements.has(node.localName); }
export function controlledAttribute(attribute) {
  if (attribute.namespaceURI) return false;
  if (attribute.name === 'contenteditable') return attribute.value.trim().toLowerCase() === 'false';
  return attributes.has(attribute.name);
}

// Parse as data and project only known literal declarations; all other CSS stays canonical.
export function controlledStyle(value) {
  if (!value) return '';
  const index = indexCssSource(`nv-projection {${value}}`), rule = index.rules[0];
  if (index.error || index.unsupported.length || index.rules.length !== 1 || rule.selector !== 'nv-projection' || rule.reason) return null;
  const accepted = new Map();
  for (const declaration of rule.declarations) {
    const { name, priority, reason } = declaration;
    if (name === 'all' || name === 'font') return null;
    if (!Object.hasOwn(styles, name)) continue;
    const item = declaration.value.trim().toLowerCase();
    if (reason || !styles[name].has(item)) return null;
    const previous = accepted.get(name);
    if (!previous?.priority || priority) accepted.set(name, { item, priority });
  }
  return [...accepted].map(([name, entry]) => `${name}: ${entry.item}${entry.priority ? ' !important' : ''};`).join(' ');
}
