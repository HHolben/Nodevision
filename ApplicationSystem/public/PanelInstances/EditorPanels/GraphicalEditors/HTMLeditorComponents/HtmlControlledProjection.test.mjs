// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlControlledProjection.test.mjs
// This module exercises production controlled projection and canonical frame transactions with inert DOM doubles.

import assert from 'node:assert/strict';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';
import { htmlEmbeddedPlaceholderKind } from './HtmlEmbeddedProjection.mjs';

const html = 'http://www.w3.org/1999/xhtml';
const constructed = [];
let failNextConstruction = false;
class Node {
  constructor(type, name = null, data = '') { this.nodeType = type; this.localName = name; this.data = data; this.namespaceURI = type === 1 ? html : null; this.childNodes = []; this.attrs = new Map(); }
  get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value, namespaceURI: null })); }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get style() { return { getPropertyValue: name => [...(this.getAttribute('style') || '').matchAll(/([\w-]+)\s*:\s*([\w-]+)/g)].filter(match => match[1] === name).at(-1)?.[2] || '', getPropertyPriority: () => '' }; }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  set textContent(value) { this.replaceChildren(document.createTextNode(value)); }
  appendChild(node) {
    if (node.nodeType === 11) { for (const child of [...node.childNodes]) this.appendChild(child); return node; }
    if (node.parentNode) node.parentNode.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
    node.parentNode = this; this.childNodes.push(node); return node;
  }
  replaceChildren(...nodes) { for (const child of this.childNodes) child.parentNode = null; this.childNodes = []; for (const node of nodes) this.appendChild(node); }
  contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
  closest(selector) { return selector === '[contenteditable="false"]' && (this.getAttribute('contenteditable') === 'false' || this.parentElement?.closest(selector)) ? this : null; }
  addEventListener() {}
  removeEventListener() {}
}
const document = { defaultView: { get DOMParser() { throw Error('DOMParser was accessed'); } },
  createElement(name) { constructed.push(name); if (name.includes('-')) throw Error('custom element constructed'); return new Node(1, name); },
  createElementNS(namespace, name) { assert.equal(namespace, html); if (failNextConstruction) { failNextConstruction = false; throw Error('construction failed'); } return this.createElement(name); },
  createTextNode(data) { return new Node(3, null, data); }, createComment(data) { return new Node(8, null, data); },
  createDocumentFragment() { return new Node(11); } };
let root = document.createElement('div'), head = document.createElement('div'), hidden = document.createElement('div');
root.ownerDocument = document;
let observer;
class Observer { constructor(callback) { this.callback = callback; this.records = []; observer = this; } observe() {} takeRecords() { return this.records.splice(0); } disconnect() { this.disconnected = true; } }
let active = true, failReplace = false, finishReplacement;
const surface = { ready: Promise.resolve(), start() {}, assertCurrent() { if (!active) throw Error('frame navigated'); }, root: () => root, head: () => head, hidden: () => hidden, setBase() {}, listen() {},
  async replace() {
    if (failReplace) { failReplace = false; throw Error('replacement unavailable'); }
    if (finishReplacement) await new Promise(resolve => { finishReplacement = resolve; });
    root = document.createElement('div'); root.ownerDocument = document;
    head = document.createElement('div'); hidden = document.createElement('div'); active = true;
  } };
const original = '<!DOCTYPE html><html><head><link rel="stylesheet" href="/probe.css"><script>authored()</script></head><body>' +
  '<p title="tip" onclick="authored()" style="font-weight: normal">Hello</p><img src="/probe.png">' +
  '<x-probe data-config="kept"><script>nested()</script></x-probe><button is="x-button">safe</button>' +
  '<svg><image href="/probe.svg"></image></svg><template><iframe src="/nested"></iframe></template>' +
  '<div style="background: url(/probe.png)">Styled</div><script>bodyAuthored()</script><object data="/object"><embed src="/embed"></object><p is="x-paragraph">Custom built-in</p><p contenteditable="false">Locked</p><div data-nv-midi-score="score.mid"></div></body></html>';
let saved, waitForSave = false, completeSave;
const session = createHtmlFrameDocument(surface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'revision', MutationObserver: Observer,
  saveRevision: async payload => { saved = payload.content; if (waitForSave) await new Promise(resolve => { completeSave = resolve; }); return { success: true }; }
});
await session.open();
assert.deepEqual(constructed.filter(name => name.includes('-')), []);
for (const name of ['script', 'iframe', 'object', 'embed', 'svg', 'template', 'button']) assert.equal(constructed.includes(name), false, name);
assert.equal(root.childNodes[1].localName, 'img');
assert.equal(root.childNodes[1].getAttribute('src'), null, 'an unauthorized source is not installed in the frame');
const paragraph = root.childNodes[0];
assert.equal(paragraph.getAttribute('onclick'), null);
assert.equal(paragraph.getAttribute('title'), 'tip');
assert.equal(paragraph.getAttribute('style'), 'font-weight: normal;');
for (const [index, name] of [[2, 'x-probe'], [3, 'button'], [4, 'svg'], [5, 'template']]) {
  assert.equal(htmlEmbeddedPlaceholderKind(root.childNodes[index]), name);
  assert.equal(root.childNodes[index].getAttribute('contenteditable'), 'false');
}
assert.equal(htmlEmbeddedPlaceholderKind(root.childNodes[7]), 'script');
assert.equal(htmlEmbeddedPlaceholderKind(root.childNodes[8]), 'object');
assert.equal(root.childNodes[9].localName, 'p'); assert.equal(root.childNodes[9].getAttribute('is'), null);
assert.equal(root.childNodes[10].getAttribute('contenteditable'), 'false');
assert.throws(() => session.setText(root.childNodes[10].childNodes[0], 'Changed'), /not editable/);
const projected = [root];
while (projected.length) {
  const node = projected.pop(); projected.push(...node.childNodes);
  for (const attribute of node.attributes) assert.doesNotMatch(attribute.name, /^(?:on.*|src|srcset|href|is|action|data)$/i);
}
assert.equal(root.childNodes[6].getAttribute('style'), null, 'resource CSS is never projected');
session.setStyle(root.childNodes[6], 'text-align', 'left');
assert.match(session.html(), /background: url\(\/probe.png\); text-align: left;/);
assert.equal(root.childNodes[6].getAttribute('style'), 'text-align: left;');
assert.equal(session.history.undo(), true); assert.equal(root.childNodes[6].getAttribute('style'), null);
session.setText(paragraph.childNodes[0], 'Edited');
session.setAttribute(paragraph, 'title', 'changed');
session.setStyle(paragraph, 'font-weight', 'bold');
assert.match(session.html(), /font-weight: normal; font-weight: bold;/);
assert.equal(session.history.undo(), true);
assert.match(session.html(), /font-weight: normal/);
assert.equal(session.history.redo(), true);
const image = root.childNodes[1]; session.duplicate(image);
assert.throws(() => session.setAttribute(paragraph, 'title', 'stale'), /element in this editor/);
assert.equal(root.childNodes.filter(node => node.localName === 'img').length, 2);
session.history.undo(); session.history.redo();
const beforeFailure = session.html(), revisionBeforeFailure = session.revision;
failNextConstruction = true;
assert.throws(() => session.duplicate(root.childNodes[0]), /construction failed/);
assert.equal(session.html(), beforeFailure); assert.equal(session.revision, revisionBeforeFailure);
await session.save();
for (const value of ['authored()', 'bodyAuthored()', 'onclick="authored()"', '/probe.png', '/probe.css', '<x-probe', 'nested()', 'is="x-button"', 'is="x-paragraph"', '<svg>', '<template>', '/nested', '/object', '/embed']) assert.ok(saved.includes(value), value);
assert.doesNotMatch(saved, /content is inactive/);
assert.match(saved, /<p contenteditable="false">Locked<\/p>/);
root.childNodes[0].childNodes[0].data = 'unexpected';
observer.records.push({ type: 'characterData', target: root.childNodes[0].childNodes[0] });
assert.throws(() => session.html(), /uncommitted/);
session.rebuildProjection();
assert.match(session.html(), /Edited/);
const oldText = root.childNodes[0].childNodes[0];
root.childNodes[0].replaceChildren(document.createTextNode(oldText.data));
assert.throws(() => session.html(), /unrecognized node/);
session.rebuildProjection(); assert.match(session.html(), /Edited/);
session.setText(root.childNodes[0].childNodes[0], 'Unsaved replacement');
const oldRoot = root, oldObserver = observer;
active = false; failReplace = true;
await assert.rejects(session.replaceFrame(), /replacement unavailable/);
assert.equal(oldObserver.disconnected, true); assert.equal(session.isDirty, true);
assert.match(session.recoveryHtml(), /Unsaved replacement/);
await assert.rejects(session.save(), /requires recovery/);
await session.replaceFrame();
assert.notEqual(root, oldRoot); assert.match(session.html(), /Unsaved replacement/);
assert.equal(session.history.undo(), true); assert.match(session.html(), /Edited/);
assert.equal(session.history.redo(), true); assert.match(session.html(), /Unsaved replacement/);
assert.throws(() => session.setText(oldRoot.childNodes[0].childNodes[0], 'stale'), /text node/);
finishReplacement = true;
const replacing = session.replaceFrame(); await Promise.resolve();
assert.equal(session.isDirty, true);
await assert.rejects(session.save(), /requires recovery/);
finishReplacement(); await replacing;
assert.match(session.html(), /Unsaved replacement/);
waitForSave = true;
const writing = session.save(); await Promise.resolve(); await Promise.resolve();
await assert.rejects(session.replaceFrame(), /cannot be replaced/);
completeSave(); await writing; assert.match(saved, /Unsaved replacement/);
oldObserver.callback([{ type: 'characterData', target: oldRoot }]);
assert.equal(session.isDirty, false, 'late callbacks from the old frame cannot dirty its replacement');
root.childNodes[0].childNodes[0].data = 'uncommitted';
observer.records.push({ type: 'characterData', target: root.childNodes[0].childNodes[0] }); active = false;
await assert.rejects(session.replaceFrame(), /uncommitted/);
assert.match(session.recoveryHtml(), /Unsaved replacement/);
active = true; session.rebuildProjection();
finishReplacement = true;
const lateReplacement = session.replaceFrame(); await Promise.resolve();
const finalObserver = observer; session.dispose(); finishReplacement();
await assert.rejects(lateReplacement, /disposed/); assert.equal(finalObserver.disconnected, true);
assert.throws(() => session.recoveryHtml(), /No canonical/);

// Image attributes stay canonical while the frame uses image-only capabilities.
active = true; finishReplacement = false;
root = document.createElement('div'); root.ownerDocument = document;
head = document.createElement('div'); hidden = document.createElement('div');
let finishImage, disposedImages = false, savedImages;
const imageResources = {
  async prepare(values) { if (values.includes('slow.png')) await new Promise(resolve => { finishImage = resolve; }); },
  display(value) { return value ? `https://nodevision.test/api/html-image-content/${value.replace(/[^a-z]/gi, '')}` : null; },
  resolveSrcset(value) { return value ? 'https://nodevision.test/api/html-image-content/responsive 1x' : null; },
  dispose() { disposedImages = true; }
};
const imageSource = '<!doctype html><html><head></head><body><div><img src="one.png" srcset="one.png 1x" alt="original" width="20" onerror="authored()"></div></body></html>';
const imageSession = createHtmlFrameDocument(surface, 'notes/page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(imageSource) }),
  createImageResources: () => imageResources, digest: async () => 'revision', MutationObserver: Observer,
  saveRevision: async payload => { savedImages = payload.content; return { success: true }; }
});
await imageSession.open();
let projectedImage = root.childNodes[0].childNodes[0];
assert.equal(projectedImage.localName, 'img');
assert.equal(projectedImage.getAttribute('src'), 'https://nodevision.test/api/html-image-content/onepng');
assert.equal(projectedImage.getAttribute('onerror'), null);
assert.equal(projectedImage.getAttribute('width'), '20');
await imageSession.setImageAttribute(projectedImage, 'src', 'two.png');
imageSession.setAttribute(projectedImage, 'alt', 'edited');
imageSession.setAttribute(projectedImage, 'width', '42');
assert.throws(() => imageSession.setAttribute(projectedImage, 'width', '-1'), /supported attribute/);
assert.equal(imageSession.history.undo(), true); assert.equal(projectedImage.getAttribute('width'), '20');
assert.equal(imageSession.history.undo(), true); assert.equal(projectedImage.getAttribute('alt'), 'original');
assert.equal(imageSession.history.undo(), true); assert.match(imageSession.html(), /src="one.png"/);
assert.equal(imageSession.history.redo(), true); assert.match(imageSession.html(), /src="two.png"/);
await imageSession.setImageAttribute(projectedImage, 'srcset', 'two.png 2x');
assert.match(imageSession.html(), /srcset="two.png 2x"/);
assert.equal(imageSession.history.undo(), true); assert.match(imageSession.html(), /srcset="one.png 1x"/);
assert.equal(imageSession.history.redo(), true); assert.match(imageSession.html(), /srcset="two.png 2x"/);
const staleImage = imageSession.setImageAttribute(projectedImage, 'src', 'slow.png');
await Promise.resolve(); imageSession.setAttribute(projectedImage, 'src', 'three.png'); finishImage();
await assert.rejects(staleImage, /changed while/);
assert.match(imageSession.html(), /src="three.png"/);
const staleRevision = imageSession.setImageAttribute(projectedImage, 'src', 'slow.png');
await Promise.resolve(); imageSession.setAttribute(projectedImage, 'alt', 'temporary'); imageSession.history.undo(); finishImage();
await assert.rejects(staleRevision, /changed while/);
imageSession.rebuildProjection(); projectedImage = root.childNodes[0].childNodes[0];
assert.equal(projectedImage.getAttribute('src'), 'https://nodevision.test/api/html-image-content/threepng');
await imageSession.replaceFrame(); projectedImage = root.childNodes[0].childNodes[0];
assert.equal(projectedImage.getAttribute('src'), 'https://nodevision.test/api/html-image-content/threepng');
imageSession.insert(root.childNodes[0], 'element', 'img');
let insertedImage = root.childNodes[0].childNodes[1];
await imageSession.setImageAttribute(insertedImage, 'src', 'new.png');
assert.match(imageSession.html(), /src="new.png"/);
assert.equal(imageSession.history.undo(), true);
assert.equal(imageSession.history.redo(), true);
await imageSession.save();
assert.match(savedImages, /src="three.png"/); assert.match(savedImages, /src="new.png"/);
assert.match(savedImages, /onerror="authored\(\)"/); assert.doesNotMatch(savedImages, /html-image-content/);
imageSession.dispose(); assert.equal(disposedImages, true);

// IoT opts into native buttons, but authored handlers, URLs and custom elements remain inert.
const { createConfinedHtmlCanonical } = await import('./HtmlConfinedCanonical.mjs');
const { createHtmlControlledProjection } = await import('./HtmlControlledProjection.mjs');
const iotParsed = createConfinedHtmlCanonical('<html><body><button is="x-danger" onclick="evil()" formaction="/attack" data-nv-iot-widget="button1">Push</button><script>evil()</script><span data-nv-iot-widget="display1" data-nv-iot-true="YES">NO</span></body></html>');
const iotRoot = document.createElement('div'); iotRoot.ownerDocument = document;
const iotProjection = createHtmlControlledProjection({ head:document.createElement('div'), body:iotRoot, hidden:document.createElement('div'), iotControls:true });
iotProjection.load('', iotParsed);
const iotButton = iotRoot.childNodes[0];
assert.equal(iotButton.localName, 'button'); assert.equal(iotButton.disabled, true); assert.equal(iotButton.getAttribute('type'), 'button');
assert.equal(iotButton.getAttribute('data-nv-iot-widget'), 'button1');
for (const attr of ['is', 'onclick', 'formaction']) assert.equal(iotButton.getAttribute(attr), null);
assert.equal(htmlEmbeddedPlaceholderKind(iotRoot.childNodes[1]), 'script');
assert.equal(iotRoot.childNodes[2].getAttribute('data-nv-iot-true'), 'YES');
iotProjection.dispose(); iotParsed.dispose();
const numericParsed=createConfinedHtmlCanonical('<html><body><input type="range" min="50" max="2000" step="50" value="500" data-nv-iot-widget="slider" onchange="evil()" formaction="/attack"><input type="text" data-nv-iot-widget="bad"></body></html>');
const numericRoot=document.createElement('div');numericRoot.ownerDocument=document;
const numericProjection=createHtmlControlledProjection({head:document.createElement('div'),body:numericRoot,hidden:document.createElement('div'),iotControls:true});
numericProjection.load('',numericParsed);const numeric=numericRoot.childNodes[0];
assert.equal(numeric.localName,'input');assert.equal(numeric.disabled,true);assert.equal(numeric.getAttribute('type'),'range');assert.equal(numeric.getAttribute('min'),'50');assert.equal(numeric.getAttribute('onchange'),null);assert.equal(numeric.getAttribute('formaction'),null);
assert.equal(htmlEmbeddedPlaceholderKind(numericRoot.childNodes[1]),'input');numericProjection.dispose();numericParsed.dispose();
