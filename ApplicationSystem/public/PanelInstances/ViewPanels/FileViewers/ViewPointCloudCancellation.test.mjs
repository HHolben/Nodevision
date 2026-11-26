// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPointCloudCancellation.test.mjs
// This test verifies point-cloud request cancellation, independent panels and discarded asynchronous initialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFile, renderPointCloudFile } from './ViewPointCloud.mjs';

class Element {
  constructor() { this.children = []; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  contains(child) { return this.children.includes(child); }
}
const documentStub = {createElement: () => new Element()};
function header() {
  const bytes = new Uint8Array(227), view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]);
  view.setUint8(24, 1); view.setUint8(25, 2);
  view.setUint16(94, 227, true); view.setUint32(96, 227, true);
  view.setUint16(105, 20, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, 1, true);
  return bytes;
}

test('superseding a preview aborts its request while another panel remains independent', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = header();
  let firstSignal;
  globalThis.fetch = (url, options) => {
    if (url.endsWith('/slow.las')) {
      firstSignal = options.signal;
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})), {once: true});
      });
    }
    return Promise.resolve(new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-226/227'}}));
  };
  try {
    const panel = new Element();
    const other = new Element();
    const pending = renderFile('slow.las', panel, null, '/Notebook');
    await renderFile('other.las', other, null, '/Notebook');
    assert.equal(firstSignal.aborted, false);
    await renderFile('new.las', panel, null, '/Notebook');
    await pending;
    assert.equal(firstSignal.aborted, true);
    assert.match(panel.children[1].textContent, /LAS 1\.2/);
    assert.match(other.children[1].textContent, /LAS 1\.2/);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

test('panel disposal aborts an in-flight preview', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  let signal;
  globalThis.fetch = (url, options) => {
    signal = options.signal;
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})), {once: true});
    });
  };
  try {
    const panel = new Element();
    const pending = renderFile('slow.las', panel, null, '/Notebook');
    panel._dispose();
    await pending;
    assert.equal(signal.aborted, true);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

test('discards a delayed renderer initialization after the panel closes', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = new Uint8Array(267);
  bytes.set(header());
  new DataView(bytes.buffer).setUint32(107, 2, true);
  globalThis.fetch = async () => new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-266/267'}});
  let resolveModules, mounted = false;
  const pendingModules = new Promise(resolve => { resolveModules = resolve; });
  try {
    const panel = new Element();
    const pending = renderPointCloudFile('cloud.las', panel, '/Notebook', {}, () => pendingModules);
    await new Promise(resolve => setImmediate(resolve));
    panel._dispose();
    resolveModules([{mountPointCloud: () => { mounted = true; }}, {}, {OrbitControls: class {}}]);
    await pending;
    assert.equal(mounted, false);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

test('closing during point-data retrieval aborts the request before display initialization', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = new Uint8Array(267);
  bytes.set(header());
  new DataView(bytes.buffer).setUint32(107, 2, true);
  let requests = 0, sampleSignal, mounted = false, signalReady;
  const ready = new Promise(resolve => { signalReady = resolve; });
  globalThis.fetch = async (url, options) => {
    requests++;
    if (requests === 1) return new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-266/267'}});
    sampleSignal = options.signal;
    signalReady();
    return new Promise((resolve, reject) => {
      sampleSignal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})), {once: true});
    });
  };
  try {
    const panel = new Element();
    const pending = renderPointCloudFile('cloud.las', panel, '/Notebook', {}, async () => {
      mounted = true;
      return [];
    });
    await ready;
    panel._dispose();
    await pending;
    assert.equal(sampleSignal.aborted, true);
    assert.equal(mounted, false);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});
