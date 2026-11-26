// Nodevision/ApplicationSystem/public/PointCloud/PointCloudReconstruction.test.mjs
// This test exercises sampled bounding-box selection, fitted-plane overlay, derived OBJ download and per-viewer resource disposal with controlled rendering substitutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPointCloud } from './PointCloudDisplay.mjs';

class Element {
  constructor() { this.children = []; this.style = {}; this.listeners = {}; this.value = ''; this.clientWidth = 400; this.clientHeight = 300; }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); if (!this.value) this.value = item.value || ''; }
  replaceChildren(...items) { this.children = items; }
  setAttribute() {}
  addEventListener(type, handler) { this.listeners[type] = handler; }
  removeEventListener(type) { delete this.listeners[type]; }
  remove() { this.removed = true; }
  click() { Element.downloadName = this.download; }
}
class Resource { dispose() { this.disposed = true; } }
class Scene { constructor() { this.objects = []; Scene.last = this; } add(item) { this.objects.push(item); } remove(item) { this.objects = this.objects.filter(value => value !== item); } }
class Geometry extends Resource { constructor() { super(); this.attrs = {}; } setAttribute(name, value) { this.attrs[name] = value; } getAttribute(name) { return this.attrs[name]; } setIndex(index) { this.index = index; } setDrawRange() {} }
class Renderer extends Resource { constructor() { super(); this.domElement = new Element(); } setSize() {} render() {} }
class Controls extends Resource { constructor() { super(); this.target = {set() {}}; } addEventListener() {} removeEventListener() {} update() {} }
class Observer { observe() {} disconnect() {} }
const THREE = {Scene, Color: class {set() {}}, PerspectiveCamera: class {constructor() {this.position = {set() {}};} updateProjectionMatrix() {}}, WebGLRenderer: Renderer, BufferGeometry: Geometry, BufferAttribute: class {constructor(array) {this.array = array;}}, PointsMaterial: class extends Resource {}, Points: class {constructor(geometry) {this.geometry = geometry;}}, MeshBasicMaterial: class extends Resource {}, Mesh: class {constructor(geometry, material) {this.geometry = geometry; this.material = material;}}, DoubleSide: 2};

test('selects loaded measurements, fits a plane and exports a non-destructive OBJ', async () => {
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  const oldCreate = URL.createObjectURL, oldRevoke = URL.revokeObjectURL;
  globalThis.document = {createElement: () => new Element()}; globalThis.ResizeObserver = Observer;
  let blob, revoked = false;
  URL.createObjectURL = value => { blob = value; return 'blob:test'; };
  URL.revokeObjectURL = () => { revoked = true; };
  const points = {count: 5, coordinates: Float64Array.from([0,0,2,1,0,2,1,1,2,0,1,2,9,9,9]), intensity: null, classification: null, returns: null, returnCounts: null, rgb: null};
  const original = points.coordinates.slice(), updates = [];
  try {
    const host = new Element();
    const dispose = mountPointCloud(host, {points, sourceName: 'fixture.ply'}, THREE, Controls, (...value) => updates.push(value));
    const section = host.children[3], fields = section.children.slice(2, 8).map(row => row.children[0]);
    ['-1','-1','1','2','2','3'].forEach((value, i) => { fields[i].value = value; });
    const [select, clear, fit, reject, download] = section.children.slice(8, 13);
    select.listeners.click();
    assert.match(section.children[13].textContent, /4 loaded sampled points selected/);
    assert.deepEqual(updates.at(-1), [4, null, true]);
    const voxelSize = section.children[14].children[0], downsample = section.children[15];
    voxelSize.value = '.5'; downsample.listeners.click();
    assert.match(section.children[13].textContent, /4 representative sampled points/);
    fit.listeners.click();
    assert.match(section.children[13].textContent, /RMS/);
    assert.equal(Scene.last.objects.length, 2);
    download.listeners.click();
    const obj = await blob.text();
    assert.match(obj, /# Source: fixture.ply/);
    assert.match(obj, /# Source indices \(zero-based\):/);
    assert.match(obj, /f 1 2 3 4/);
    assert.equal(Element.downloadName, 'nodevision-fitted-plane.obj');
    reject.listeners.click();
    assert.equal(Scene.last.objects.length, 1);
    clear.listeners.click();
    assert.deepEqual(updates.at(-1), [5, null, false]);
    assert.deepEqual(points.coordinates, original);
    dispose(); assert.equal(revoked, true);
  } finally { globalThis.document = oldDocument; globalThis.ResizeObserver = oldObserver; URL.createObjectURL = oldCreate; URL.revokeObjectURL = oldRevoke; }
});
