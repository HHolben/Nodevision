// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlSourceCanonicalIntegration.test.mjs
// This module tests production source-to-canonical associations and serialization with inert DOM doubles.

import assert from 'node:assert/strict';
import { createHtmlSourceDocument } from './HtmlSourceDocument.mjs';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';

class FakeNode {
  constructor(type, name = '', data = '') { this.nodeType = type; this.localName = name; this.data = data; this.childNodes = []; this.parentNode = null; }
  append(...nodes) { for (const node of nodes) { node.remove(); this.childNodes.push(node); node.parentNode = this; } }
  remove() { if (!this.parentNode) return; const siblings = this.parentNode.childNodes; siblings.splice(siblings.indexOf(this), 1); this.parentNode = null; }
  replaceWith(node) { const parent = this.parentNode, index = parent.childNodes.indexOf(this); node.remove(); parent.childNodes[index] = node; node.parentNode = parent; this.parentNode = null; }
  replaceChildren(...nodes) { for (const node of this.childNodes) node.parentNode = null; this.childNodes = []; this.append(...nodes); }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get textContent() { return this.nodeType === 3 || this.nodeType === 8 ? this.data : this.childNodes.map(node => node.textContent).join(''); }
  set textContent(value) { if (this.nodeType === 3 || this.nodeType === 8) this.data = value; else this.replaceChildren(new FakeNode(3, '', value)); }
  cloneNode(deep) { const copy = new FakeNode(this.nodeType, this.localName, this.data); if (deep) copy.append(...this.childNodes.map(node => node.cloneNode(true))); return copy; }
  contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
}
class Element extends FakeNode {
  constructor(name) { super(1, name); this.namespaceURI = 'http://www.w3.org/1999/xhtml'; this.attrs = new Map(); this.dataset = {}; }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
  hasAttributes() { return this.attrs.size > 0; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  removeAttribute(name) { this.attrs.delete(name); }
  matches() { return false; }
  querySelectorAll(selector) {
    const result = [];
    const visit = node => { for (const child of node.childNodes) { if (child.nodeType === 1) { if (selector === '*') result.push(child); visit(child); } } };
    visit(this); return result;
  }
  cloneNode(deep) { const copy = new Element(this.localName); copy.attrs = new Map(this.attrs); copy.dataset = { ...this.dataset }; if (deep) copy.append(...this.childNodes.map(node => node.cloneNode(true))); return copy; }
  get outerHTML() { return `<${this.localName}${[...this.attrs].map(([name, value]) => ` ${name}="${value}"`).join('')}>${this.childNodes.map(serialize).join('')}</${this.localName}>`; }
}
function serialize(node) { return node.nodeType === 1 ? node.outerHTML : node.nodeType === 8 ? `<!--${node.data}-->` : node.data; }
function element(name, children = [], attributes = {}) { const node = new Element(name); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value); node.append(...children); return node; }
const text = value => new FakeNode(3, '', value);
let parsed;
function documentFixture(value = 'hello') {
  const doc = new FakeNode(9), head = element('head', [element('title', [text('Original')]), element('script', [text('authored()')])]);
  const body = element('body', [element('p', [text(value)], { onclick: 'authored()' }), element('object', [], { data: 'child.html' })]);
  const html = element('html', [head, body], { lang: 'en' });
  doc.append(new FakeNode(10, '', '<!DOCTYPE html>'), html);
  Object.assign(doc, { head, body, documentElement: html, querySelector: () => null });
  parsed = doc; return doc;
}
const frame = { defaultView: { DOMParser: class { parseFromString(value) { return documentFixture(value.includes('updated') ? 'updated' : 'hello'); } },
  XMLSerializer: class { serializeToString(node) { return serialize(node); } }, crypto: { randomUUID: (() => { let n = 0; return () => `random-${++n}`; })() } },
  createElement: name => new Element(name), createComment: value => new FakeNode(8, '', value) };
const head = new Element('div'), body = new Element('div'), hidden = new Element('div');
body.ownerDocument = frame;
const source = createHtmlSourceDocument({ head, body, hidden, canonical: true });
source.load('<!doctype html><html><body>source</body></html>');
const paragraph = body.children[0], projectedText = paragraph.childNodes[0], placeholder = body.children[1];
const canonicalText = parsed.body.children[0].childNodes[0], canonicalObject = parsed.body.children[1];
assert.equal(source.canonical.idForProjection(projectedText), source.canonical.idForNode(canonicalText));
assert.equal(source.canonical.idForProjection(placeholder), source.canonical.idForNode(canonicalObject));
assert.equal(paragraph.getAttribute('onclick'), null, 'authored handlers are removed from the projection');
assert.equal(placeholder.localName, 'span');
const id = source.canonical.idForProjection(projectedText);
frame.defaultView = null;
source.canonical.transact({ id, type: 'text', expected: 'hello', value: 'updated' }, () => { projectedText.data = 'updated'; });
const saved = source.canonical.html();
assert.match(saved, /<p onclick="authored\(\)">updated<\/p>/);
assert.match(saved, /<script>authored\(\)<\/script>/);
assert.match(saved, /<object data="child.html">/);
assert.match(saved, /<html lang="en">/);
assert.doesNotMatch(saved, /data-nv-origin|data-nv-embedded/);
source.dispose();

const authored = '<!doctype html><html lang="en"><head><title>Original</title><script>authored()</script></head><body><p onclick="authored()">hello</p><object data="child.html"></object></body></html>';
frame.defaultView = { DOMParser: class { parseFromString(value) { return documentFixture(value.includes('updated') ? 'updated' : 'hello'); } },
  XMLSerializer: class { serializeToString(node) { return serialize(node); } }, crypto: { randomUUID: () => 'frame' } };
const prepared = createConfinedHtmlCanonical(authored, 'prepared');
const rebuilt = createHtmlSourceDocument({ head, body, hidden, canonical: true });
rebuilt.load(authored, prepared);
const firstText = body.children[0].childNodes[0], stableId = prepared.canonical.idForProjection(firstText);
prepared.canonical.transact({ type: 'text', id: stableId, expected: 'hello', value: 'updated' }, () => {});
rebuilt.load(prepared.canonical.html(), prepared);
const nextText = body.children[0].childNodes[0];
assert.notEqual(nextText, firstText);
assert.equal(prepared.canonical.idForProjection(nextText), stableId);
assert.equal(prepared.canonical.projectionForId(stableId), nextText);
assert.equal(prepared.canonical.idForProjection(firstText), null);
assert.equal(rebuilt.originalContent, authored);
assert.match(prepared.canonical.html(), /<p onclick="authored\(\)">updated<\/p>/);
rebuilt.dispose(); prepared.dispose();

const mismatch = createConfinedHtmlCanonical(authored.replace('onclick="authored()"', 'onclick="different()"'), 'mismatch');
const refused = createHtmlSourceDocument({ head, body, hidden, canonical: true });
assert.throws(() => refused.load(mismatch.originalContent, mismatch), /differs from its canonical source/);
assert.match(mismatch.canonical.html(), /onclick="different\(\)"/);
refused.dispose(); mismatch.dispose();
