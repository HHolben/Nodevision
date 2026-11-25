// Nodevision/ApplicationSystem/public/panels/toolbarFeedback.test.mjs
// These tests verify that toolbar height tracking observes padding and border changes and falls back when border-box observation is unavailable.
import assert from 'node:assert/strict';
import { ensureGlobalToolbarHeightObserver } from './toolbarFeedback.mjs';

let height = 40, published = '', callback, lastOptions, throwForBorder = false, disconnected = 0;
const toolbar = { getBoundingClientRect: () => ({ height }), offsetHeight: 0 };
globalThis.document = {
  querySelector: selector => selector === '#global-toolbar' ? toolbar : null,
  documentElement: { style: { setProperty: (key, value) => { if (key === '--nv-global-toolbar-height') published = value; } } },
};
globalThis.window = { addEventListener() {} };
globalThis.ResizeObserver = class {
  constructor(fn) { callback = fn; }
  observe(target, options) {
    assert.equal(target, toolbar);
    if (throwForBorder && options) throw new TypeError('Unsupported box option');
    lastOptions = options;
  }
  disconnect() { disconnected++; }
};

ensureGlobalToolbarHeightObserver();
assert.deepEqual(lastOptions, { box: 'border-box' });
assert.equal(published, '40px');
height = 85;
callback();
assert.equal(published, '85px', 'a border-box resize republishes the visible toolbar height');
throwForBorder = true;
ensureGlobalToolbarHeightObserver();
assert.equal(disconnected, 1);
assert.equal(lastOptions, undefined, 'older observers fall back to their default box');
