// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewPointCloud.test.mjs
// Check bounded preview reads, unsupported servers and stale viewer ownership with isolated panel fixtures.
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

test('reads only a bounded range and reports a local LAS header', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const panel = new Element(), bytes = header();
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/Notebook/sample.las');
    assert.equal(options.headers.Range, 'bytes=0-374');
    return new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-226/227'}});
  };
  try {
    await renderFile('sample.las', panel, null, '/Notebook');
    assert.match(panel.children[1].textContent, /LAS 1\.2 · 0 points/);
    assert.match(panel.children[3].textContent, /not yet identified/);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

test('rejects full responses without buffering and does not update a superseded panel', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  let cancelled = false;
  globalThis.fetch = async () => ({status: 200, ok: true, body: {cancel: async () => { cancelled = true; }}});
  try {
    const panel = new Element();
    await renderFile('sample.las', panel, null, '/Notebook');
    assert.equal(cancelled, true);
    assert.match(panel.children[1].textContent, /did not honor/);
    const stale = new Element();
    await renderFile('sample.las', stale, null, '/Notebook', {isCurrent: () => false});
    assert.equal(stale.children[1].textContent, 'Reading LAS header…');
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});



test('encodes Notebook filename segments without treating filename punctuation as a URL suffix', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = header();
  globalThis.fetch = async url => {
    assert.equal(url, '/Notebook/folder/scan%20%231.las');
    return new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-226/227'}});
  };
  try {
    const panel = new Element();
    await renderFile('folder/scan #1.las', panel, null, '/Notebook');
    assert.equal(panel.children[2].href, '/Notebook/folder/scan%20%231.las');
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});


test('loads point records into a display and disposes it through the panel lifecycle', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = new Uint8Array(267);
  bytes.set(header());
  const view = new DataView(bytes.buffer);
  view.setUint32(107, 2, true);
  let requests = 0, disposed = 0, mounted = 0, changeCount;
  globalThis.fetch = async () => {
    requests++;
    return new Response(bytes, {status: 206, headers: {'content-range': 'bytes 0-266/267'}});
  };
  const loadModules = async () => [{mountPointCloud: (panel, sample, three, controls, onCountChange) => {
    changeCount = onCountChange;
    mounted++;
    assert.equal(sample.points.count, 2);
    return () => { disposed++; };
  }}, {}, {OrbitControls: class {}}];
  try {
    const panel = new Element();
    await renderPointCloudFile('cloud.las', panel, '/Notebook', {}, loadModules);
    assert.equal(requests, 2);
    assert.equal(mounted, 1);
    assert.match(panel.children[1].textContent, /2 of 2 points displayed/);
    changeCount(1);
    assert.match(panel.children[1].textContent, /1 of 2 points displayed \(distributed source indices; partial preview\)/);
    panel._dispose();
    assert.equal(disposed, 1);
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});


test('shows source WKT as text without interpreting it or injecting markup', async () => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  globalThis.document = documentStub;
  const bytes = new Uint8Array(227 + 54 + 8 + 20);
  bytes.set(header());
  const view = new DataView(bytes.buffer);
  view.setUint32(96, 227 + 54 + 8, true);
  view.setUint32(100, 1, true);
  view.setUint32(107, 1, true);
  bytes.set(new TextEncoder().encode('LASF_Projection'), 229);
  view.setUint16(227 + 18, 2112, true);
  view.setUint16(227 + 20, 8, true);
  bytes.set(new TextEncoder().encode('<script>'), 227 + 54);
  globalThis.fetch = async () => new Response(bytes, {status: 206, headers: {'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`}});
  const loadModules = async () => [{mountPointCloud: () => () => {}}, {}, {OrbitControls: class {}}];
  try {
    const panel = new Element();
    await renderPointCloudFile('cloud.las', panel, '/Notebook', {}, loadModules);
    assert.match(panel.children[3].textContent, /not yet identified/);
    assert.equal(panel.children[5].children[1].textContent, '<script>');
    panel._dispose();
  } finally { globalThis.document = oldDocument; globalThis.fetch = oldFetch; }
});

