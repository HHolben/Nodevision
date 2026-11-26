// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/insertMediaWidgetLifecycle.test.mjs
// This test checks that a media toolbar widget discarded while its module map loads cannot resume initialization against a stale host.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupToolbarWidgets } from '../panels/toolbarWidgets.mjs';

class Element {
  constructor() { this.children = []; this.style = {}; this.dataset = {}; this.innerHTML = ''; }
  appendChild(child) { this.children.push(child); return child; }
  append(...children) { this.children.push(...children); }
  querySelector() { return null; }
  addEventListener() {}
}

test('a discarded media host does not resume after its module-map request resolves', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch, oldWindow = globalThis.window, oldMutationObserver = globalThis.MutationObserver;
  globalThis.document = {createElement: () => new Element(), addEventListener() {}, querySelectorAll: () => []};
  globalThis.window = {addEventListener() {}, NodevisionState: {currentMode: 'Default'}};
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  const { initToolbarWidget } = await import('./insertMediaWidget.mjs');
  let resolveFetch;
  globalThis.fetch = () => new Promise(resolve => { resolveFetch = resolve; });
  try {
    const host = new Element();
    const pending = initToolbarWidget(host);
    cleanupToolbarWidgets({children: [host]});
    resolveFetch({ok: true, text: async () => 'Extension,Family\npng,Image\n'});
    await pending;
    assert.equal(host.__nvToolbarDiscarded, true);
    assert.equal(host.children.length, 2);
    assert.equal(host.children[0].children.length, 0);
    assert.equal(host.children[1].children.length, 0);
  } finally {
    globalThis.document = oldDocument;
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
    globalThis.MutationObserver = oldMutationObserver;
  }
});


test('a live media host initializes its configured family buttons', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch, oldWindow = globalThis.window;
  globalThis.document = {createElement: () => new Element(), addEventListener() {}, querySelectorAll: () => []};
  globalThis.window = {addEventListener() {}, NodevisionState: {currentMode: 'Default'}};
  globalThis.fetch = async () => ({ok: true, text: async () => 'Extension,Family\npng,Image\n'});
  try {
    const { initToolbarWidget } = await import('./insertMediaWidget.mjs');
    const host = new Element();
    await initToolbarWidget(host);
    assert.equal(host.children[0].children.length, 1);
    assert.equal(host.children[0].children[0].textContent, 'Insert Image');
  } finally {
    globalThis.document = oldDocument;
    globalThis.fetch = oldFetch;
    globalThis.window = oldWindow;
  }
});
