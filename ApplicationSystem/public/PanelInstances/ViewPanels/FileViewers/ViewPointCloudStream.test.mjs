// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPointCloudStream.test.mjs
// This test verifies that a large LAS preview can request a full-stream sample and that panel disposal cancels a pending scan without replacing the retained display.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPointCloudFile } from './ViewPointCloud.mjs';

class Element {
  constructor() { this.children = []; this.textContent = ''; this.listeners = {}; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
  contains(child) { return this.children.includes(child); }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  remove() { this.removed = true; }
}
function source() {
  const count = 1700000;
  const bytes = new Uint8Array(227 + count * 20);
  const view = new DataView(bytes.buffer);
  bytes.set([76, 65, 83, 70]); view.setUint8(24, 1); view.setUint8(25, 2);
  view.setUint16(94, 227, true); view.setUint32(96, 227, true);
  view.setUint16(105, 20, true); view.setUint32(107, count, true);
  for (const offset of [131, 139, 147]) view.setFloat64(offset, 1, true);
  view.setInt32(227 + (count - 1) * 20, 123, true);
  return bytes;
}
function makeFetch(bytes, onScan) {
  return async (url, options) => {
    const requested = Number(options.headers.Range.split('-')[1]);
    if (requested === bytes.length - 1 && onScan) return onScan(options);
    const end = Math.min(requested, bytes.length - 1);
    return new Response(bytes.subarray(0, end + 1), {status: 206, headers: {'content-range': `bytes 0-${end}/${bytes.length}`}});
  };
}

test('full-stream action replaces the prefix only after a successful sample', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = {createElement: () => new Element()};
  const bytes = source();
  globalThis.fetch = makeFetch(bytes);
  const samples = [], disposed = [];
  const modules = async () => [{mountPointCloud: (host, sample) => {
    samples.push(sample);
    return () => disposed.push(sample);
  }}, {}, {OrbitControls: class {}}];
  try {
    const panel = new Element();
    await renderPointCloudFile('large.las', panel, '/Notebook', {}, modules);
    assert.equal(samples[0].sampling, 'source-order prefix');
    const button = panel.children.find(child => child.textContent === 'Scan entire file for distributed preview');
    assert.ok(button);
    await button.listeners.click();
    assert.equal(samples[1].sampling, 'distributed source indices (full stream)');
    assert.equal(samples[1].points.sourceIndices[99999], 1699999);
    assert.equal(samples[1].points.coordinates[99999 * 3], 123);
    assert.equal(disposed.length, 1);
    assert.match(panel.children[1].textContent, /distributed source indices \(full stream\)/);
    panel._dispose();
    assert.equal(disposed.length, 2);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

test('closing the panel aborts a pending full scan', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = {createElement: () => new Element()};
  const bytes = source();
  let signal, displayCount = 0;
  globalThis.fetch = makeFetch(bytes, options => {
    signal = options.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}));
  });
  try {
    const panel = new Element();
    await renderPointCloudFile('large.las', panel, '/Notebook', {}, async () => [{mountPointCloud: () => { displayCount++; return () => {}; }}, {}, {OrbitControls: class {}}]);
    const button = panel.children.find(child => child.textContent === 'Scan entire file for distributed preview');
    const pending = button.listeners.click();
    panel._dispose();
    await pending;
    assert.equal(signal.aborted, true);
    assert.equal(displayCount, 1);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});
