// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlCanonicalDocument.test.mjs
// This module tests canonical ownership, node associations and atomic text/title edits with inert DOM doubles.

import assert from 'node:assert/strict';
import { createHtmlCanonicalDocument } from './HtmlCanonicalDocument.mjs';

class Node {
  constructor(type, name, value = '') { this.nodeType = type; this.name = name; this.data = value; this.childNodes = []; this.attrs = {}; }
  append(...children) { for (const child of children) { child.parentNode = this; this.childNodes.push(child); } }
  contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  setAttribute(name, value) { this.attrs[name] = value; }
  removeAttribute(name) { delete this.attrs[name]; }
  clone() { const copy = new Node(this.nodeType, this.name, this.data); copy.attrs = { ...this.attrs }; copy.append(...this.childNodes.map(node => node.clone())); return copy; }
}
const document = new Node(9, '#document'), body = new Node(1, 'body'), paragraph = new Node(1, 'p');
const text = new Node(3, '#text', 'before'), script = new Node(1, 'script'), embedded = new Node(1, 'object');
paragraph.attrs.onclick = 'authored()'; script.append(new Node(3, '#text', 'authored()')); embedded.attrs.data = 'child.html';
paragraph.append(text); body.append(paragraph, script, embedded); document.append(body);
const serialize = node => node.nodeType === 3 ? node.data : `<${node.name}${Object.entries(node.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${node.childNodes.map(serialize).join('')}</${node.name}>`;
const canonical = createHtmlCanonicalDocument(document, serialize, 'session-a');
const projection = body.clone(); canonical.bindTree(body, projection);
const projectedText = projection.childNodes[0].childNodes[0];
const textId = canonical.idForProjection(projectedText), elementId = canonical.idForProjection(projection.childNodes[0]);
assert.equal(canonical.idForNode(text), textId); assert.equal(canonical.assertNode(textId), true);
assert.notEqual(textId, elementId);
const placeholder = new Node(1, 'span'); canonical.associateReplacement(projection.childNodes[2], placeholder);
assert.equal(canonical.idForProjection(placeholder), canonical.idForNode(embedded));
assert.throws(() => canonical.associateReplacement(new Node(1, 'span'), placeholder), /no source association/);
let synchronized = false;
canonical.transact({ type: 'text', id: textId, expected: 'before', value: 'after' }, () => { synchronized = true; });
assert.equal(synchronized, true);
assert.match(canonical.html(), /after/);
assert.match(canonical.html(), /onclick="authored\(\)"/);
assert.match(canonical.html(), /<script>authored\(\)<\/script>/);
assert.match(canonical.html(), /<object data="child.html">/);
assert.throws(() => canonical.transact({ type: 'text', id: textId, expected: 'before', value: 'wrong' }, () => {}), /preimage/);
assert.throws(() => canonical.transact({ type: 'text', id: textId, value: 'wrong' }, () => { throw Error('projection failed'); }), /projection failed/);
assert.equal(text.data, 'after');
assert.throws(() => canonical.transact({ type: 'text', id: textId, value: 'wrong' }, () => {}, () => { throw Error('validation failed'); }), /validation failed/);
assert.equal(text.data, 'after');
canonical.transact({ type: 'title', id: elementId, value: 'hello' }, () => {});
assert.match(canonical.html(), /title="hello"/);
canonical.transact({ type: 'title', id: elementId, expected: 'hello', value: null }, () => {});
assert.doesNotMatch(canonical.html(), /title=/);
assert.throws(() => canonical.transact({ type: 'attribute', id: elementId, value: 'unsafe' }, () => {}), /Unsupported/);
body.childNodes = [script, embedded];
paragraph.parentNode = null;
assert.throws(() => canonical.assertNode(textId), /stale/);
const second = createHtmlCanonicalDocument(document, serialize, 'session-b');
assert.throws(() => second.assertNode(textId), /stale/);
canonical.dispose(); canonical.dispose();
assert.throws(() => canonical.html(), /disposed/);
second.dispose();
