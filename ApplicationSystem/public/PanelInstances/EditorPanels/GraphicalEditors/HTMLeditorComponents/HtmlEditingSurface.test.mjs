// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEditingSurface.test.mjs
// This module tests editing-frame setup, ownership, navigation invalidation and cleanup with DOM doubles.

import assert from 'node:assert/strict';
import { createHtmlEditingSurface } from './HtmlEditingSurface.mjs';

class Element {
  constructor(name) { this.localName = name; this.attrs = new Map(); this.events = new Map(); this.style = {}; this.isConnected = true; this.clientLeft = 2; this.clientTop = 3; }
  setAttribute(name, value) { this.attrs.set(name, value); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  addEventListener(name, listener) { const list = this.events.get(name) || new Set(); list.add(listener); this.events.set(name, list); }
  removeEventListener(name, listener) { this.events.get(name)?.delete(listener); }
  emit(name) { for (const listener of this.events.get(name) || []) listener({ type: name }); }
  replaceChildren(...children) { this.children = children; }
  appendChild(child) { this.child = child; }
  remove() { this.isConnected = false; }
  getBoundingClientRect() { return { left: 10, top: 20 }; }
  focus() { this.focused = true; }
}
function fixture() {
  const doc = { body: new Element('body'), head: new Element('head'), createElement: name => new Element(name), defaultView: { getSelection: () => 'frame selection' } };
  const frame = new Element('iframe'); frame.contentDocument = doc;
  const host = new Element('host'); host.ownerDocument = { location: { href: 'http://localhost:3000/' }, createElement: name => { assert.equal(name, 'iframe'); return frame; } };
  return { host, frame, doc };
}
const first = fixture();
let invalidated = 0;
const surface = createHtmlEditingSurface(first.host, { onInvalidated: () => invalidated++ });
assert.equal(first.frame.getAttribute('sandbox'), 'allow-same-origin');
assert.doesNotMatch(first.frame.getAttribute('sandbox'), /allow-scripts|allow-forms|allow-top-navigation/);
assert.equal(first.host.child, first.frame);
assert.throws(() => surface.root(), /unavailable/);
first.frame.emit('load'); await surface.ready;
assert.equal(surface.document(), first.doc);
assert.equal(surface.root().contentEditable, 'true');
assert.equal(surface.selection(), 'frame selection');
surface.setBase('/Notebook/folder/test.html');
assert.equal(first.doc.head.child.href, 'http://localhost:3000/Notebook/folder/');
assert.deepEqual(surface.toParentPoint(4, 5), { x: 16, y: 28 });
surface.focus(); assert.equal(surface.root().focused, true);
let clicks = 0;
surface.listen(surface.root(), 'click', () => clicks++);
surface.root().emit('click'); assert.equal(clicks, 1);
first.frame.contentDocument = { body: new Element('body') };
assert.throws(() => surface.root(), /navigated/);
first.frame.emit('load'); assert.equal(invalidated, 1);
assert.equal(first.doc.body.children[1].events.get('click').size, 0);
surface.dispose(); surface.dispose();
assert.equal(first.frame.isConnected, false);
assert.throws(() => surface.document(), /unavailable/);
const second = fixture();
const pending = createHtmlEditingSurface(second.host);
pending.dispose();
await assert.rejects(pending.ready, /disposed/);
const third = fixture();
const lazy = createHtmlEditingSurface(third.host, { lazy: true });
assert.equal(lazy.frame, null);
assert.equal(third.host.child, undefined);
lazy.start();
assert.match(third.frame.srcdoc, /default-src 'none'/);
assert.match(third.frame.srcdoc, /style-src 'unsafe-inline'/);
third.frame.emit('load'); await lazy.ready;
lazy.dispose();
const frames = [];
const host = new Element('host');
host.ownerDocument = { location: { href: 'http://localhost/' }, createElement() {
  const frame = new Element('iframe');
  frame.contentDocument = { body: new Element('body'), head: new Element('head'), createElement: name => new Element(name), defaultView: {} };
  frames.push(frame); return frame;
} };
const replacing = createHtmlEditingSurface(host);
frames[0].emit('load'); await replacing.ready;
const oldRoot = replacing.root(); let events = 0;
replacing.listen(oldRoot, 'click', () => events++);
const replacement = replacing.replace();
assert.equal(frames[0].isConnected, false); assert.equal(oldRoot.events.get('click').size, 0);
assert.equal(frames[1].getAttribute('sandbox'), 'allow-same-origin');
assert.match(frames[1].srcdoc, /default-src 'none'/);
frames[1].emit('load'); await replacement;
assert.notEqual(replacing.root(), oldRoot); oldRoot.emit('click'); assert.equal(events, 0);
const lateReplacement = replacing.replace(); replacing.dispose();
await assert.rejects(lateReplacement, /disposed/);
frames[2].emit('load'); assert.throws(() => replacing.root(), /unavailable/);
