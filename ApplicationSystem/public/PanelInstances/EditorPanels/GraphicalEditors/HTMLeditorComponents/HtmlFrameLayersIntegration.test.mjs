// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameLayersIntegration.test.mjs
// This module exercises the shared Layers provider and frame selection with inert DOM doubles.

import assert from 'node:assert/strict';
import { createHtmlFrameLayers } from './HtmlFrameLayers.mjs';
class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.nodeType = 1; this.style = {}; this.dataset = {}; this.children = []; this.events = new Map(); this.textContent = ''; }
  append(...nodes) { for (const node of nodes) this.appendChild(node); }
  appendChild(node) { this.children.push(node); node.parentElement = this; return node; }
  set innerHTML(value) { if (!value) this.children = []; }
  getAttribute() { return null; }
  closest(selector) { return selector.startsWith('button') && this.tagName === 'BUTTON' ? this : null; }
  contains(node) { return this === node || this.children.some(child => child.contains?.(node)); }
  addEventListener(type, fn) { this.events.set(type, fn); }
  removeEventListener(type, fn) { if (this.events.get(type) === fn) this.events.delete(type); }
  scrollIntoView() {}
}
globalThis.Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
globalThis.NodeFilter = { SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_SKIP: 3, FILTER_REJECT: 2 };
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.document = { createElement: tag => new Element(tag) };
const win = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }), addEventListener() {}, removeEventListener() {} };
const root = new Element(), layer = new Element(); layer.id = 'article'; root.append(layer);
const doc = { isConnected: true, defaultView: win, querySelector() { return null; },
  createTreeWalker() { let used = false; return { nextNode() { if (used) return null; used = true; return layer; } }; } };
root.ownerDocument = layer.ownerDocument = doc;
const subscribers = new Set(); let selected = null;
const selection = { getElement: () => selected, selectElement(element) { if (selected === element) return; selected = element; for (const fn of subscribers) fn(); },
  subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); } };
root.__nvHtmlSelection = selection;
const provider = createHtmlFrameLayers(root, selection, () => {}), host = new Element();
provider.attachHost(host);
const list = host.children[0], row = list.children[0].children[0], [visibility, button] = row.children;
assert.equal(visibility.disabled, true); assert.equal(button.textContent, 'Article');
list.events.get('click')({ target: button, stopPropagation() {} });
assert.equal(selected, layer, 'selecting a layer uses the frame selection owner');
assert.equal(subscribers.size, 1);
provider.dispose();
assert.equal(subscribers.size, 0); assert.match(host.textContent, /unavailable/);
