// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/EPUBXhtml.mjs
// Refuse lossy XHTML projections and serialize edited chapters as well-formed XML.
const XMLNS = 'http://www.w3.org/2000/xmlns/';

function parseXml(source) {
  if (/<!DOCTYPE[^>]*\[/i.test(source) || /<!ENTITY\b/i.test(source)) throw Error('XHTML internal entity declarations are unsupported.');
  const document = new DOMParser().parseFromString(source, 'application/xhtml+xml');
  if (document.querySelector('parsererror') || document.documentElement?.localName !== 'html' || document.documentElement.namespaceURI !== 'http://www.w3.org/1999/xhtml') throw Error('EPUB chapter is not well-formed XHTML.');
  return document;
}
function attributes(element) {
  return [...element.attributes].filter(attribute => attribute.namespaceURI !== XMLNS)
    .map(attribute => [attribute.namespaceURI || '', attribute.localName, attribute.value].join('\u0000')).sort();
}
function sameNode(left, right) {
  if (left.nodeType !== right.nodeType) return false;
  if (left.nodeType === Node.ELEMENT_NODE) {
    if (left.namespaceURI !== right.namespaceURI || left.localName !== right.localName || JSON.stringify(attributes(left)) !== JSON.stringify(attributes(right))) return false;
  } else if (left.nodeType === Node.DOCUMENT_TYPE_NODE) {
    if (left.name !== right.name || left.publicId !== right.publicId || left.systemId !== right.systemId) return false;
  } else if (left.nodeType !== Node.DOCUMENT_NODE && left.nodeValue !== right.nodeValue) return false;
  const children = node => [...node.childNodes].filter(child => !(node.nodeType === Node.ELEMENT_NODE && node.localName === 'html' && child.nodeType === Node.TEXT_NODE && !child.nodeValue.trim()));
  const a = children(left), b = children(right);
  return a.length === b.length && a.every((child, index) => sameNode(child, b[index]));
}
export function prepareXhtml(source) {
  const original = parseXml(source);
  const match = source.match(/^<\?xml\b[^?]*\?>/i);
  return { original, declaration:match ? match[0] : '', editorSource:match ? source.slice(match[0].length) : source };
}
export function serializeXhtml(html, declaration = '') {
  const document = new DOMParser().parseFromString(html, 'text/html'), serializer = new XMLSerializer();
  const output = [...document.childNodes].map(node => serializer.serializeToString(node)).join('');
  const xml = (declaration ? declaration + '\n' : '') + output;
  parseXml(xml);
  return xml;
}
export function assertXhtmlProjection(original, html) {
  const projected = parseXml(serializeXhtml(html));
  if (!sameNode(original, projected)) throw Error('This XHTML chapter cannot be edited without losing XML structure.');
}
