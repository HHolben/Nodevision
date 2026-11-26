// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/PointOverlay.test.mjs
// This test verifies explicit-CRS LAS map comparison, horizontal placement, stale terrain rejection and load cancellation with a simulated DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';
import { mountPointOverlay } from './PointOverlay.mjs';

class Element {
  constructor() { this.children = []; this.value = ''; this.style = {}; this.listeners = {}; }
  append(...nodes) { for (const node of nodes) { this.children.push(node); if (!this.value && node.value) this.value = node.value; } }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  removeEventListener(name) { delete this.listeners[name]; }
  remove() { this.removed = true; }
}
function find(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children || []) { const result = find(child, predicate); if (result) return result; }
  return null;
}
const turn = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
  return {uuid:'one',position:{x:5,z:7},userData:{terrainRuntime:{generator:{terrainSampler:{coordinateFrame:frame}}}}};
}

test('maps an explicitly declared LAS sample and clears it after terrain switching', async () => {
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const host = new Element(), root = fixture();
    let active = root;
    const sample = {header:{pointCount:2},points:{count:2,coordinates:Float64Array.from([410000,4011000,100,410010,4010990,110])},sampling:'all source points'};
    const overlay = mountPointOverlay({host,terrain:() => active,redraw() {},fetchSample:async () => sample});
    find(host,node => node['aria-label'] === 'LAS Notebook path').value = '/Notebook/sample.las';
    find(host,node => node['aria-label'] === 'Declared LAS projected CRS').value = 'EPSG:26917';
    find(host,node => node.textContent === 'Compare LAS sample').onclick();
    await turn();
    const output = find(host,node => node['aria-live'] === 'polite');
    assert.match(output.textContent, /2 mapped/);
    assert.match(output.textContent, /user-declared and unverified/);
    const marks = [], context = {save() {},restore() {},fillRect:(...args) => marks.push(args)};
    overlay.draw(context,{x:5,z:7,width:40,height:40,metresPerPixel:1},root);
    assert.deepEqual(marks, [[19,19,2,2],[29,29,2,2]]);
    assert.match(output.textContent, /2 within the current viewport/);
    active = {...root,uuid:'two'};
    overlay.draw(context,{x:5,z:7,width:40,height:40,metresPerPixel:1},active);
    assert.match(output.textContent, /Terrain changed/);
    overlay.dispose();
  } finally { globalThis.document = previous; }
});

test('aborts a pending LAS request on panel disposal and ignores its late result', async () => {
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const host = new Element(), root = fixture();
    let resolve, signal;
    const overlay = mountPointOverlay({host,terrain:() => root,redraw() {},fetchSample:(_,value) => {signal = value; return new Promise(done => {resolve = done;});}});
    find(host,node => node['aria-label'] === 'LAS Notebook path').value = '/Notebook/sample.las';
    find(host,node => node['aria-label'] === 'Declared LAS projected CRS').value = 'EPSG:26917';
    find(host,node => node.textContent === 'Compare LAS sample').onclick();
    await turn();
    overlay.dispose();
    assert.equal(signal.aborted, true);
    resolve({header:{pointCount:1},points:{count:1,coordinates:Float64Array.from([410000,4011000,0])},sampling:'all'});
    await turn();
    assert.equal(host.children[0].removed, true);
  } finally { globalThis.document = previous; }
});

test('invalidates an in-flight comparison when the declared source changes', async () => {
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const host = new Element(), root = fixture();
    let resolve, signal;
    const overlay = mountPointOverlay({host,terrain:() => root,redraw() {},fetchSample:(_,value) => {signal = value; return new Promise(done => {resolve = done;});}});
    const source = find(host,node => node['aria-label'] === 'LAS Notebook path');
    source.value = '/Notebook/old.las';
    find(host,node => node['aria-label'] === 'Declared LAS projected CRS').value = 'EPSG:26917';
    find(host,node => node.textContent === 'Compare LAS sample').onclick();
    await turn();
    source.value = '/Notebook/new.las';
    source.listeners.input();
    assert.equal(signal.aborted, true);
    resolve({header:{pointCount:1},points:{count:1,coordinates:Float64Array.from([410000,4011000,0])},sampling:'all'});
    await turn();
    assert.match(find(host,node => node['aria-live'] === 'polite').textContent, /Source or declared CRS changed/);
    overlay.dispose();
  } finally { globalThis.document = previous; }
});

test('aborts an in-flight comparison when the selected terrain changes', async () => {
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const host = new Element(), root = fixture();
    let active = root, signal, resolve;
    const overlay = mountPointOverlay({host,terrain:() => active,redraw() {},fetchSample:(_,value) => {signal = value; return new Promise(done => {resolve = done;});}});
    find(host,node => node['aria-label'] === 'LAS Notebook path').value = '/Notebook/old.las';
    find(host,node => node['aria-label'] === 'Declared LAS projected CRS').value = 'EPSG:26917';
    find(host,node => node.textContent === 'Compare LAS sample').onclick();
    await turn();
    active = {...root,uuid:'other'};
    overlay.draw({}, {}, active);
    assert.equal(signal.aborted, true);
    resolve({header:{pointCount:1},points:{count:1,coordinates:Float64Array.from([410000,4011000,0])},sampling:'all'});
    await turn();
    assert.match(find(host,node => node['aria-live'] === 'polite').textContent, /Terrain changed/);
    overlay.dispose();
  } finally { globalThis.document = previous; }
});

test('rejects a mismatched CRS before reading the LAS source', async () => {
  const previous = globalThis.document;
  globalThis.document = {createElement:() => new Element()};
  try {
    const host = new Element(), root = fixture();
    let requests = 0;
    const overlay = mountPointOverlay({host,terrain:() => root,redraw() {},fetchSample:async () => { requests++; }});
    find(host,node => node['aria-label'] === 'LAS Notebook path').value = '/Notebook/sample.las';
    find(host,node => node['aria-label'] === 'Declared LAS projected CRS').value = 'EPSG:32634';
    find(host,node => node.textContent === 'Compare LAS sample').onclick();
    await turn();
    assert.equal(requests, 0);
    assert.match(find(host,node => node['aria-live'] === 'polite').textContent, /exactly matching/);
    overlay.dispose();
  } finally { globalThis.document = previous; }
});
