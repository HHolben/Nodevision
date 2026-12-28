// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlConfinedCanonical.mjs
// This module parses canonical HTML as data without creating browser nodes or loading authored resources.

import { defaultTreeAdapter, parse, serializeOuter } from '../../../../vendor/html-canonical-parser/parse5.mjs';
import { createHtmlCanonicalDocument } from './HtmlCanonicalDocument.mjs';
import { randomId } from '../../../../utils/randomId.mjs';

export function createConfinedHtmlCanonical(content, id = randomId()) {
  const originalContent = String(content ?? '');
  if (/<\?(?:php\b|=|xml\b)/i.test(originalContent)) {
    throw new Error('PHP and XML source must be edited in the source editor; graphical HTML cannot preserve their syntax.');
  }
  // DOMParser's HTML projection also parses noscript with scripting disabled.
  const options = { scriptingEnabled: false, sourceCodeLocationInfo: true };
  const tree = parse(originalContent, options);
  const unescaped = new Set(['style', 'script', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);
  const stripInitialNewline = new Set(['pre', 'listing', 'textarea']);
  const escapeReturn = value => {
    if (value.includes('\u0000')) throw new Error('Canonical HTML contains an unsupported null character.');
    return value.replace(/\r/g, '\u0000');
  };
  const serializerAdapter = { ...defaultTreeAdapter,
    getAttrList(node) { return defaultTreeAdapter.getAttrList(node).map(attribute => ({ ...attribute, value: escapeReturn(attribute.value) })); },
    getTextNodeContent(node) {
      let value = defaultTreeAdapter.getTextNodeContent(node);
      const parent = defaultTreeAdapter.getParentNode(node);
      if (value.includes('\r') && parent?.namespaceURI === 'http://www.w3.org/1999/xhtml' && unescaped.has(parent.tagName)) {
        throw new Error('Carriage returns in raw HTML text cannot be serialized safely.');
      }
      // HTML parsing removes one initial LF immediately after these start tags.
      if (value.startsWith('\n') && parent?.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
          stripInitialNewline.has(parent.tagName) && defaultTreeAdapter.getChildNodes(parent)[0] === node) value = `\n${value}`;
      return escapeReturn(value);
    } };
  const doctype = tree.childNodes.find(node => node.nodeName === '#documentType');
  const location = doctype?.sourceCodeLocation;
  const doctypeSource = location && originalContent.slice(location.startOffset, location.endOffset);
  // Locations are needed only for the doctype, whose public and system identifiers
  // are otherwise discarded by parse5's default HTML serializer.
  const pending = [tree];
  while (pending.length) {
    const node = pending.pop();
    delete node.sourceCodeLocation;
    for (const child of node.childNodes || []) pending.push(child);
    if (node.content) pending.push(node.content);
  }
  const wrappers = new WeakMap(), originals = new WeakMap();
  function cloneTree(node, parent = null) {
    const copy = { ...node, parentNode: parent };
    if (node.attrs) copy.attrs = node.attrs.map(attribute => ({ ...attribute }));
    if (node.childNodes) copy.childNodes = node.childNodes.map(child => cloneTree(child, copy));
    if (node.content) copy.content = cloneTree(node.content);
    return copy;
  }
  function wrap(raw) {
    if (!raw) return null;
    if (wrappers.has(raw)) return wrappers.get(raw);
    const wrapper = {
      get nodeType() { return raw.nodeName === '#document' ? 9 : raw.nodeName === '#document-fragment' ? 11 :
        raw.nodeName === '#text' ? 3 : raw.nodeName === '#comment' ? 8 : raw.nodeName === '#documentType' ? 10 : 1; },
      get localName() { return raw.tagName || null; },
      get namespaceURI() { return raw.namespaceURI || null; },
      get attributes() { return raw.attrs?.map(attribute => ({
        name: attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name,
        localName: attribute.name, namespaceURI: attribute.namespace || null, value: attribute.value
      })); },
      get childNodes() { return (raw.childNodes || []).map(wrap); },
      get parentNode() { return wrap(raw.parentNode); },
      get content() { return wrap(raw.content); },
      get data() { return raw.value ?? raw.data; },
      set data(value) { if (raw.nodeName === '#text') raw.value = value; else raw.data = value; },
      getAttribute(name) { return raw.attrs?.find(attribute => attribute.name === name && !attribute.namespace)?.value ?? null; },
      setAttribute(name, value) {
        const attribute = raw.attrs.find(item => item.name === name && !item.namespace);
        if (attribute) attribute.value = value; else raw.attrs.push({ name, value });
      },
      removeAttribute(name) { raw.attrs = raw.attrs.filter(attribute => attribute.name !== name || attribute.namespace); },
      cloneNode() { return wrap(cloneTree(raw)); },
      createElement(name) {
        return wrap({ nodeName: name, tagName: name, attrs: [], namespaceURI: 'http://www.w3.org/1999/xhtml', childNodes: [], parentNode: null });
      },
      createTextNode(value) { return wrap({ nodeName: '#text', value, parentNode: null }); },
      removeChild(child) {
        const node = originals.get(child), index = raw.childNodes?.indexOf(node) ?? -1;
        if (!node || node.parentNode !== raw || index < 0) throw new Error('The canonical removal target is invalid.');
        raw.childNodes.splice(index, 1); node.parentNode = null;
      },
      insertBefore(child, reference) {
        const node = originals.get(child), anchor = reference && originals.get(reference);
        if (!node || !raw.childNodes || (anchor && anchor.parentNode !== raw)) throw new Error('The canonical insertion target is invalid.');
        const children = raw.childNodes;
        const oldParent = node.parentNode, index = oldParent?.childNodes?.indexOf(node) ?? -1;
        if ((oldParent && index < 0) || (anchor && !children.includes(anchor)) || anchor === node) throw new Error('The canonical insertion target is invalid.');
        if (oldParent) oldParent.childNodes.splice(index, 1);
        children.splice(anchor ? children.indexOf(anchor) : children.length, 0, node);
        node.parentNode = raw;
      }
    };
    wrappers.set(raw, wrapper);
    originals.set(wrapper, raw);
    return wrapper;
  }
  const document = wrap(tree);
  const html = tree.childNodes.find(node => node.tagName === 'html');
  const head = html?.childNodes.find(node => node.tagName === 'head');
  const body = html?.childNodes.find(node => node.tagName === 'body');
  if (!head || !body) throw new Error('The canonical HTML document has no head or body.');
  const canonical = createHtmlCanonicalDocument(document, () => tree.childNodes.map(node =>
    node === doctype && doctypeSource ? doctypeSource :
      serializeOuter(node, { ...options, treeAdapter: serializerAdapter }).replace(/\u0000/g, '&#13;')).join(''), id);
  return Object.freeze({ document, head: wrap(head), body: wrap(body), canonical, originalContent,
    dispose: () => canonical.dispose() });
}
