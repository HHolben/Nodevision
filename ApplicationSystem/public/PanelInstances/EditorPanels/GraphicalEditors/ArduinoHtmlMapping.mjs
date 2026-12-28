// Source locations from the inert HTML parser connect graphical edits to a
// specific embedded literal. No browser parses or executes authored markup.
import { parse } from '../../../vendor/html-canonical-parser/parse5.mjs';

// The projection is created from the same parse tree, so child indices and tag
// names identify an element without changing authored markup. Reject placeholders
// and stale paths rather than falling back to a potentially ambiguous match.
export function htmlElementPath(root, element) {
  const path = [];
  let node = element;
  while (node && node !== root) {
    if (node.nodeType !== 1 || !node.parentNode) throw Error('The selected element is no longer in the webpage.');
    const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
    if (index < 0) throw Error('The selected element is no longer in the webpage.');
    path.unshift({ index, tag:node.localName });
    node = node.parentNode;
  }
  if (node !== root) throw Error('The selected element belongs to another webpage.');
  return { path };
}

export function findArduinoHtmlElement(html, identity = null) {
  const tree = parse(html, { sourceCodeLocationInfo:true, scriptingEnabled:false });
  const pending = [tree], matches = [];
  while (pending.length) {
    const node = pending.pop();
    pending.push(...(node.childNodes || []));
    if (identity === null || typeof identity === 'object' ? node.tagName === 'body' : node.attrs?.some(attr => attr.name === 'id' && attr.value === identity)) matches.push(node);
  }
  if (matches.length !== 1) throw Error('The selected HTML element has no unique source mapping. Edit it in source.');
  let node = matches[0];
  if (identity && typeof identity === 'object') {
    if (!Array.isArray(identity.path)) throw Error('The selection has an invalid source mapping.');
    for (const step of identity.path) {
      node = node.childNodes?.[step.index];
      if (!node || node.tagName !== step.tag) throw Error('The selected element changed or is inactive content; select it again or edit in source.');
    }
  }
  if (!node.sourceCodeLocation) throw Error('The selected HTML element has no explicit source location. Edit it in source.');
  return node;
}

export function resolveHtmlElementPath(root, identity) {
  let node = root;
  for (const step of identity?.path || []) {
    node = node.childNodes?.[step.index];
    if (!node || node.nodeType !== 1 || node.localName !== step.tag) return null;
  }
  return node === root ? null : node;
}

export function insertionPoint(html, id = null) {
  const node = findArduinoHtmlElement(html, id), location = node.sourceCodeLocation?.endTag;
  if (!location) throw Error('The selected element has no explicit closing tag; select a container.');
  return { start:location.startOffset, anchor:html.slice(location.startOffset, location.endOffset) };
}

const escapeAttribute = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
export function attributeEdit(html, id, name, value) {
  if (!/^(?:id|name|title|aria-label|placeholder|value|min|max|step|width|height|disabled|required|style)$/.test(name)) throw Error('This property is not supported for embedded HTML.');
  const node = findArduinoHtmlElement(html, id), location = node.sourceCodeLocation, attr = location.attrs?.[name];
  const replacement = value === null ? '' : ` ${name}="${escapeAttribute(value)}"`;
  if (attr) {
    // Include the preceding separator only when it is a single space.
    const start = html[attr.startOffset-1] === ' ' ? attr.startOffset-1 : attr.startOffset;
    return {start,end:attr.endOffset,previous:html.slice(start,attr.endOffset),next:replacement};
  }
  if (value === null) return null;
  const start = location.startTag.endOffset - (html[location.startTag.endOffset-2] === '/' ? 2 : 1);
  return {start,end:start,previous:'',next:replacement,anchor:html.slice(start,location.startTag.endOffset)};
}

export function labelEdit(html, id, value) {
  let node = findArduinoHtmlElement(html, id);
  if (node.tagName === 'input' && node.parentNode?.tagName === 'label') node = node.parentNode;
  const texts = (node.childNodes || []).filter(child => child.nodeName === '#text' && child.value.trim());
  if (texts.length !== 1 || !texts[0].sourceCodeLocation) throw Error('The label has no unique literal text. Edit it in source.');
  const {startOffset:start,endOffset:end} = texts[0].sourceCodeLocation;
  const old = html.slice(start,end), whitespace = old.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return {start,end,previous:old,next:whitespace[1]+String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+whitespace[3]};
}
