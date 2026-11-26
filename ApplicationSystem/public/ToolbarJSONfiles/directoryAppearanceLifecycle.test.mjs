// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/directoryAppearanceLifecycle.test.mjs
// This test verifies directory appearance toolbar listener ownership when widgets are replaced, discarded, or cleaned out of order.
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

test('replacing and discarding directory widgets releases only their own listeners', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  const listeners = new Map();
  globalThis.document = {getElementById: () => ({}), createElement: () => new Element()};
  globalThis.window = {
    NodevisionState: {},
    addEventListener(type, handler) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(handler); },
    removeEventListener(type, handler) { listeners.get(type)?.delete(handler); }
  };
  try {
    const { initToolbarWidget } = await import('./directoryAppearanceWidget.mjs');
    const first = new Element(), second = new Element();
    await initToolbarWidget(first);
    const oldCleanup = first.__nvDirectoryAppearanceCleanup;
    assert.equal([...listeners.values()].reduce((sum, set) => sum + set.size, 0), 2);
    await initToolbarWidget(second);
    assert.equal([...listeners.values()].reduce((sum, set) => sum + set.size, 0), 2);
    oldCleanup();
    assert.equal([...listeners.values()].reduce((sum, set) => sum + set.size, 0), 2);
    cleanupToolbarWidgets({children: [second]});
    assert.equal([...listeners.values()].reduce((sum, set) => sum + set.size, 0), 0);
    assert.equal(second.listeners.size, 0);
    assert.equal(second.__nvDirectoryAppearanceCleanup, undefined);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});

test('a stale directory read cannot overwrite the newly active widget', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  const created = [], requests = [];
  globalThis.document = {getElementById: () => ({}), createElement: () => { const element = new Element(); created.push(element); return element; }};
  globalThis.window = {NodevisionState: {selectedFiles: [{path: 'first', isDirectory: true}]}, addEventListener() {}, removeEventListener() {}};
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  try {
    const { initToolbarWidget } = await import('./directoryAppearanceWidget.mjs');
    const first = new Element(), second = new Element();
    const pendingFirst = initToolbarWidget(first);
    globalThis.window.NodevisionState.selectedFiles = [{path: 'second', isDirectory: true}];
    const pendingSecond = initToolbarWidget(second);
    requests[1]({ok: true, json: async () => ({directories: {second: {appearance: {fillColor: '#00FF00'}}}})});
    await pendingSecond;
    assert.equal(created[9].value, '#00FF00');
    requests[0]({ok: true, json: async () => ({directories: {first: {appearance: {fillColor: '#FF0000'}}}})});
    await pendingFirst;
    assert.equal(created[9].value, '#00FF00');
    cleanupToolbarWidgets({children: [second]});
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
  }
});

test('a completed save for an old widget does not repaint the newly active widget', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch, oldCustomEvent = globalThis.CustomEvent;
  const created = [];
  let resolveSave;
  globalThis.document = {getElementById: () => ({}), createElement: () => { const element = new Element(); created.push(element); return element; }};
  globalThis.window = {NodevisionState: {selectedFiles: [{path: 'old-save', isDirectory: true}]}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') return new Promise(resolve => { resolveSave = resolve; });
    const paths = JSON.parse(decodeURIComponent(String(url).split('paths=')[1]));
    const directories = Object.fromEntries(paths.map(path => [path, {appearance: {fillColor: path === 'new-save' ? '#00FF00' : '#FF0000'}}]));
    return {ok: true, json: async () => ({directories})};
  };
  try {
    const { initToolbarWidget } = await import('./directoryAppearanceWidget.mjs');
    const first = new Element(), second = new Element();
    await initToolbarWidget(first);
    created[1].value = '#0000FF';
    const pendingSave = created[1].listeners.get('change')();
    globalThis.window.NodevisionState.selectedFiles = [{path: 'new-save', isDirectory: true}];
    await initToolbarWidget(second);
    assert.equal(created[9].value, '#00FF00');
    resolveSave({ok: true, json: async () => ({success: true, appearance: {fillColor: '#0000FF'}})});
    await pendingSave;
    assert.equal(created[9].value, '#00FF00');
    cleanupToolbarWidgets({children: [second]});
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
    globalThis.CustomEvent = oldCustomEvent;
  }
});
