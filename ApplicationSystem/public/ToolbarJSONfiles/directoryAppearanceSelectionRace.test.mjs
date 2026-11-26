// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/directoryAppearanceSelectionRace.test.mjs
// This test verifies that older directory appearance reads cannot overwrite a newer selection in the same widget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupToolbarWidgets } from '../panels/toolbarWidgets.mjs';

class Element {
  constructor() { this.style = {}; this.dataset = {}; this.classList = {add() {}}; this.listeners = new Map(); this.fields = new Map(); }
  appendChild() {}
  insertBefore() {}
  setAttribute() {}
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  removeEventListener(type, handler) { if (this.listeners.get(type) === handler) this.listeners.delete(type); }
  querySelector(selector) {
    if (!this.fields.has(selector)) this.fields.set(selector, new Element());
    return this.fields.get(selector);
  }
  querySelectorAll() { return []; }
}

test('older reads cannot overwrite a later selection of the same directory', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  const created = [], requests = [], listeners = new Map();
  globalThis.document = {getElementById: () => ({}), createElement: () => { const element = new Element(); created.push(element); return element; }};
  globalThis.window = {
    NodevisionState: {selectedFiles: [{path: 'rev-a', isDirectory: true}]},
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); }
  };
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  const response = (path, color) => ({ok: true, json: async () => ({directories: {[path]: {appearance: {fillColor: color}}}})});
  try {
    const { initToolbarWidget } = await import('./directoryAppearanceWidget.mjs');
    const host = new Element();
    const pending = initToolbarWidget(host);
    globalThis.window.NodevisionState.selectedFiles = [{path: 'rev-b', isDirectory: true}];
    listeners.get('nodevision-file-selection-set-changed')();
    globalThis.window.NodevisionState.selectedFiles = [{path: 'rev-a', isDirectory: true}];
    listeners.get('nodevision-file-selection-set-changed')();
    requests[2](response('rev-a', '#00FF00'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[1].value, '#00FF00');
    requests[0](response('rev-a', '#FF0000'));
    requests[1](response('rev-b', '#0000FF'));
    await pending;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[1].value, '#00FF00');
    listeners.get('nodevision-file-selection-set-changed')();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[1].value, '#00FF00', 'a stale response must not poison the shared cache');
    cleanupToolbarWidgets({children: [host]});
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
  }
});
