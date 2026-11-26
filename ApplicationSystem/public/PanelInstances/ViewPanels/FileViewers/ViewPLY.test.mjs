// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPLY.test.mjs
// This test verifies bounded PLY point-view integration, polygonal delegation, independent instance ownership and cancellation with controlled browser substitutes.
import test from 'node:test';
import assert from 'node:assert/strict';

class Element {
  constructor() { this.children = []; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); }
  replaceChildren(...children) { this.children = children; }
}
const text = 'ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nend_header\n1 2 3\n4 5 6\n';
function fetchBytes(bytes) {
  return async (url, options) => {
    const end = Math.min(Number(options.headers.Range.split('-')[1]), bytes.length - 1);
    return new Response(bytes.subarray(0, end + 1), {status: 206, headers: {'content-range': `bytes 0-${end}/${bytes.length}`}});
  };
}

test('point files use the shared renderer with independent disposal', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  globalThis.window = {}; globalThis.document = {createElement: () => new Element()};
  globalThis.fetch = fetchBytes(new TextEncoder().encode(text));
  const {renderPlyFile} = await import('./ViewPLY.mjs');
  let disposed = 0, mounts = 0;
  const modules = async () => [{mountPointCloud: (panel, sample) => { mounts++; assert.equal(sample.points.intensity, null); return () => { disposed++; }; }}, {}, {OrbitControls: class {}}];
  try {
    const a = new Element(), b = new Element();
    await renderPlyFile('one.ply', a, null, '/Notebook', {}, modules);
    await renderPlyFile('two.ply', b, null, '/Notebook', {}, modules);
    assert.equal(mounts, 2);
    assert.match(a.children[0].textContent, /2 of 2 points displayed/);
    assert.match(a.children[2].textContent, /Sample bounds: 1 to 4; 2 to 5; 3 to 6/);
    a._dispose(); assert.equal(disposed, 1);
    b._dispose(); assert.equal(disposed, 2);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; globalThis.fetch = oldFetch; }
});

test('polygonal PLY retains the existing text delegate', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  globalThis.window = {}; globalThis.document = {createElement: () => new Element()};
  globalThis.fetch = fetchBytes(new TextEncoder().encode(text.replace('end_header', 'element face 1\nproperty list uchar int vertex_indices\nend_header')));
  const {renderPlyFile} = await import('./ViewPLY.mjs');
  let delegated = 0;
  try {
    const panel = new Element();
    await renderPlyFile('mesh.ply', panel, null, '/Notebook', {}, async () => { throw Error('renderer should not load'); }, async () => { delegated++; });
    assert.equal(delegated, 1);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; globalThis.fetch = oldFetch; }
});

test('closing an in-flight point preview aborts loading and prevents display', async () => {
  const oldDocument = globalThis.document, oldWindow = globalThis.window, oldFetch = globalThis.fetch;
  globalThis.window = {}; globalThis.document = {createElement: () => new Element()};
  const {renderPlyFile} = await import('./ViewPLY.mjs');
  let signal, mounted = false;
  globalThis.fetch = (url, options) => {
    signal = options.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}));
  };
  try {
    const panel = new Element();
    const pending = renderPlyFile('slow.ply', panel, null, '/Notebook', {}, async () => { mounted = true; return []; });
    panel._dispose(); await pending;
    assert.equal(signal.aborted, true);
    assert.equal(mounted, false);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; globalThis.fetch = oldFetch; }
});
