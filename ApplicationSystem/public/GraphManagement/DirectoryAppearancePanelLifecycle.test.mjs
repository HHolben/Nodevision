// Nodevision/ApplicationSystem/public/GraphManagement/DirectoryAppearancePanelLifecycle.test.mjs
// This test verifies per-panel directory appearance selection ordering and cleanup without requiring a browser workspace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountDirectoryAppearanceControls } from './DirectoryAppearancePanelControls.mjs';

class Element {
  constructor() { this.children = []; this.style = {}; this.dataset = {}; this.listeners = new Map(); this.value = ''; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); }
  addEventListener(type, handler) { this.listeners.set(type, handler); }
  removeEventListener(type, handler) { if (this.listeners.get(type) === handler) this.listeners.delete(type); }
  querySelector(selector) { return selector === '[data-directory-appearance-status]' ? this.children.find(child => child.dataset.directoryAppearanceStatus) : null; }
  querySelectorAll() { return []; }
}

test('a delayed prior directory read cannot repaint a newer panel selection', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  const created = [], requests = [], listeners = new Map();
  globalThis.document = {getElementById: () => ({}), createElement: () => { const item = new Element(); created.push(item); return item; }};
  globalThis.window = {
    NodevisionState: {selectedFiles: [{path: 'panel-a', isDirectory: true}]},
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); }
  };
  globalThis.fetch = () => new Promise(resolve => requests.push(resolve));
  const response = (path, color) => ({ok: true, json: async () => ({directories: {[path]: {appearance: {fillColor: color}}}})});
  try {
    const mount = new Element();
    const cleanup = mountDirectoryAppearanceControls(mount);
    globalThis.window.NodevisionState.selectedFiles = [{path: 'panel-b', isDirectory: true}];
    listeners.get('nodevision-file-selection-set-changed')();
    requests[1](response('panel-b', '#00FF00'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[7].value, '#00FF00');
    requests[0](response('panel-a', '#FF0000'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[7].value, '#00FF00');
    assert.equal(created[1].textContent, 'panel-b');
    cleanup();
    assert.equal(listeners.size, 0);
    assert.equal(created[2].listeners.size, 0);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
  }
});

test('closing a panel prevents a pending read from updating its controls', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  const created = [], listeners = new Map();
  let resolveRead;
  globalThis.document = {getElementById: () => ({}), createElement: () => { const item = new Element(); created.push(item); return item; }};
  globalThis.window = {
    NodevisionState: {selectedFiles: [{path: 'panel-close', isDirectory: true}]},
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); }
  };
  globalThis.fetch = () => new Promise(resolve => { resolveRead = resolve; });
  try {
    const mount = new Element();
    const cleanup = mountDirectoryAppearanceControls(mount);
    cleanup();
    resolveRead({ok: true, json: async () => ({directories: {'panel-close': {appearance: {fillColor: '#FF0000'}}}})});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[1].textContent, 'No directory selected');
    assert.equal(created[7].value, '');
    assert.equal(listeners.size, 0);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
  }
});

test('an old panel save does not repaint a newer selected directory', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch, oldEvent = globalThis.CustomEvent;
  const created = [], listeners = new Map();
  let resolveSave;
  globalThis.document = {getElementById: () => ({}), createElement: () => { const item = new Element(); created.push(item); return item; }};
  globalThis.window = {
    NodevisionState: {selectedFiles: [{path: 'panel-save-old', isDirectory: true}]},
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); },
    dispatchEvent() {}
  };
  globalThis.CustomEvent = class { constructor(type, options) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') return new Promise(resolve => { resolveSave = resolve; });
    const paths = JSON.parse(decodeURIComponent(String(url).split('paths=')[1]));
    const directories = Object.fromEntries(paths.map(path => [path, {appearance: {fillColor: path === 'panel-save-new' ? '#00FF00' : '#FF0000'}}]));
    return {ok: true, json: async () => ({directories})};
  };
  try {
    const mount = new Element();
    const cleanup = mountDirectoryAppearanceControls(mount);
    await new Promise(resolve => setImmediate(resolve));
    created[6].value = '#0000FF';
    created[6].listeners.get('change')();
    globalThis.window.NodevisionState.selectedFiles = [{path: 'panel-save-new', isDirectory: true}];
    listeners.get('nodevision-file-selection-set-changed')();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[7].value, '#00FF00');
    resolveSave({ok: true, json: async () => ({success: true, appearance: {fillColor: '#0000FF'}})});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(created[7].value, '#00FF00');
    assert.equal(created[1].textContent, 'panel-save-new');
    cleanup();
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
    globalThis.CustomEvent = oldEvent;
  }
});
