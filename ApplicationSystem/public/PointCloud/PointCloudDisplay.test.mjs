// Nodevision/ApplicationSystem/public/PointCloud/PointCloudDisplay.test.mjs
// This test checks point display initialization, interaction callbacks and owned resource disposal using isolated renderer substitutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPointCloud } from './PointCloudDisplay.mjs';

class Element {
  constructor() { this.children = []; this.style = {}; this.listeners = {}; this.clientWidth = 500; this.clientHeight = 360; this.value = ''; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  appendChild(item) { this.children.push(item); if (!this.value) this.value = item.value; }
  setAttribute() {}
  addEventListener(type, handler) { this.listeners[type] = handler; }
  removeEventListener(type) { delete this.listeners[type]; }
  getBoundingClientRect() { return {left: 0, top: 0, width: 500, height: 360}; }
  remove() { this.removed = true; }
}
class Resource { dispose() { this.disposed = true; } }
class Scene { add(point) { this.point = point; } }
class Camera { constructor() { this.position = {set() {}}; } updateProjectionMatrix() {} }
class Renderer extends Resource {
  constructor() { super(); this.domElement = new Element(); Renderer.last = this; }
  setSize() {}
  render() { this.draws = (this.draws ?? 0) + 1; }
}
class Geometry extends Resource {
  constructor() { super(); this.attributes = {}; Geometry.last = this; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getAttribute(name) { return this.attributes[name]; }
  setDrawRange(start, count) { this.drawRange = {start, count}; }
}
class Material extends Resource { constructor(options) { super(); Object.assign(this, options); Material.last = this; } }
class Attribute { constructor(array) { this.array = array; } }
class Controls extends Resource {
  constructor() { super(); this.target = {set() {}}; this.listeners = {}; Controls.last = this; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  removeEventListener(name) { delete this.listeners[name]; }
  update() {}
}
class Observer { constructor(callback) { this.callback = callback; Observer.last = this; } observe() {} disconnect() { this.disconnected = true; } }
class Raycaster { constructor() { this.params = {Points: {}}; } setFromCamera() {} intersectObject() { return [{index: 1}]; } }
const THREE = {Raycaster, Vector2: class {}, Color: class { set(value) { this.value = value; } }, Scene, PerspectiveCamera: Camera, WebGLRenderer: Renderer, BufferGeometry: Geometry, BufferAttribute: Attribute, PointsMaterial: Material, Points: class {}};

test('owns rendering, color controls, resize observation and disposal per display', () => {
  const oldDocument = globalThis.document;
  const oldObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: () => new Element()};
  globalThis.ResizeObserver = Observer;
  const points = {count: 2, coordinates: Float64Array.from([1, 2, 3, 4, 5, 6]), intensity: Uint16Array.from([0, 5]), classification: Uint8Array.from([1, 2]), returns: Uint8Array.from([1, 2]), returnCounts: Uint8Array.from([1, 3]), rgb: null};
  try {
    const host = new Element();
    const dispose = mountPointCloud(host, {points}, THREE, Controls);
    assert.equal(Geometry.last.attributes.position.array.length, 6);
    assert.ok(Renderer.last.draws > 0);
    const [color, size, fit, background, density] = host.children[0].children;
    density.value = "2";
    density.listeners.change();
    assert.deepEqual(Geometry.last.drawRange, {start: 0, count: 2});
    color.value = 'classification';
    const originalAttribute = Geometry.last.attributes.color;
    color.listeners.change();
    assert.equal(Geometry.last.attributes.color, originalAttribute);
    assert.equal(originalAttribute.needsUpdate, true);
    size.value = '7';
    size.listeners.input();
    assert.equal(Material.last.size, 7);
    fit.listeners.click();
    background.value = '#ffffff';
    background.listeners.change();
    Renderer.last.domElement.listeners.click({clientX: 20, clientY: 20});
    assert.match(host.children[1].textContent, /X 4, Y 5, Z 6; intensity 5; classification 2; return 2 of 3/);
    dispose();
    assert.deepEqual(Renderer.last.domElement.listeners, {});
    assert.equal(Observer.last.disconnected, true);
    assert.equal(Renderer.last.disposed, true);
    assert.equal(Geometry.last.disposed, true);
    assert.equal(Material.last.disposed, true);
    assert.equal(Controls.last.disposed, true);
    assert.deepEqual(Controls.last.listeners, {});
  } finally {
    globalThis.document = oldDocument;
    globalThis.ResizeObserver = oldObserver;
  }
});

test('removes partial interface when the WebGL renderer cannot initialize', () => {
  const oldDocument = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  const points = {count: 1, coordinates: Float64Array.from([1, 2, 3]), intensity: Uint16Array.from([0]), classification: Uint8Array.from([1]), rgb: null};
  try {
    const host = new Element();
    const broken = {...THREE, WebGLRenderer: class { constructor() { throw Error('WebGL unavailable'); } }};
    assert.throws(() => mountPointCloud(host, {points}, broken, Controls), /WebGL unavailable/);
    assert.equal(host.children[0].removed, true);
    assert.equal(host.children[1].removed, true);
    assert.equal(host.children[2].removed, true);
  } finally {
    globalThis.document = oldDocument;
  }
});

test('disposes renderer and buffers when navigation control setup fails', () => {
  const oldDocument = globalThis.document;
  globalThis.document = {createElement: () => new Element()};
  const points = {count: 1, coordinates: Float64Array.from([1, 2, 3]), intensity: Uint16Array.from([0]), classification: Uint8Array.from([1]), rgb: null};
  try {
    const host = new Element();
    assert.throws(() => mountPointCloud(host, {points}, THREE, class { constructor() { throw Error('controls failed'); } }), /controls failed/);
    assert.equal(Renderer.last.disposed, true);
    assert.equal(Geometry.last.disposed, true);
    assert.equal(Material.last.disposed, true);
    assert.equal(host.children[0].removed, true);
  } finally {
    globalThis.document = oldDocument;
  }
});

test('disposes all resources if resize observation fails during initialization', () => {
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: () => new Element()};
  globalThis.ResizeObserver = class { observe() { throw Error('observer failed'); } disconnect() {} };
  const points = {count: 1, coordinates: Float64Array.from([1, 2, 3]), intensity: Uint16Array.from([0]), classification: Uint8Array.from([1]), rgb: null};
  try {
    assert.throws(() => mountPointCloud(new Element(), {points}, THREE, Controls), /observer failed/);
    assert.equal(Renderer.last.disposed, true);
    assert.equal(Geometry.last.disposed, true);
    assert.equal(Material.last.disposed, true);
    assert.equal(Controls.last.disposed, true);
    assert.deepEqual(Renderer.last.domElement.listeners, {});
  } finally {
    globalThis.document = oldDocument;
    globalThis.ResizeObserver = oldObserver;
  }
});

test('density control changes draw count while inspection retains source identity', () => {
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: () => new Element()};
  globalThis.ResizeObserver = Observer;
  const count = 100000;
  const points = {count, coordinates: new Float64Array(count * 3), intensity: new Uint16Array(count), classification: new Uint8Array(count), returns: new Uint8Array(count), returnCounts: new Uint8Array(count), rgb: null};
  points.coordinates[(count - 1) * 3] = 99;
  try {
    const host = new Element();
    let displayed = null;
    const dispose = mountPointCloud(host, {points}, THREE, Controls, value => { displayed = value; });
    const density = host.children[0].children[4];
    assert.deepEqual(density.children.map(option => option.value), ['10000', '50000', '100000']);
    density.value = '10000';
    density.listeners.change();
    assert.equal(displayed, 10000);
    assert.deepEqual(Geometry.last.drawRange, {start: 0, count: 10000});
    Renderer.last.domElement.listeners.click({clientX: 20, clientY: 20});
    assert.match(host.children[1].textContent, /Source point 100000: X 99/);
    dispose();
    assert.deepEqual(density.listeners, {});
  } finally { globalThis.document = oldDocument; globalThis.ResizeObserver = oldObserver; }
});

test('point formats without LAS attributes expose only applicable color modes', () => {
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: () => new Element()};
  globalThis.ResizeObserver = Observer;
  const points = {count: 2, coordinates: Float64Array.from([1, 2, 3, 4, 5, 6]), intensity: null, classification: null, returns: null, returnCounts: null, rgb: null};
  try {
    const host = new Element();
    const dispose = mountPointCloud(host, {points}, THREE, Controls);
    assert.deepEqual(host.children[0].children[0].children.map(option => option.value), ['height']);
    Renderer.last.domElement.listeners.click({clientX: 20, clientY: 20});
    assert.match(host.children[1].textContent, /X 4, Y 5, Z 6\./);
    dispose();
  } finally { globalThis.document = oldDocument; globalThis.ResizeObserver = oldObserver; }
});

test('classification filter replaces and disposes geometry without altering source points', () => {
  const oldDocument = globalThis.document, oldObserver = globalThis.ResizeObserver;
  globalThis.document = {createElement: () => new Element()}; globalThis.ResizeObserver = Observer;
  const points = {count: 3, coordinates: Float64Array.from([1,2,3,4,5,6,7,8,9]), intensity: Uint16Array.from([10,20,30]), classification: Uint8Array.from([2,5,2]), returns: Uint8Array.from([1,1,1]), returnCounts: Uint8Array.from([1,1,1]), rgb: null};
  const changes = [];
  try {
    const host = new Element();
    const dispose = mountPointCloud(host, {points}, THREE, Controls, (count, filter) => changes.push([count, filter]));
    const filter = host.children[0].children[5];
    assert.deepEqual(filter.children.map(option => option.value), ['', '2', '5']);
    const oldGeometry = Geometry.last;
    filter.value = '2'; filter.listeners.change();
    assert.equal(oldGeometry.disposed, true);
    assert.equal(Geometry.last.attributes.position.array.length, 6);
    assert.deepEqual(changes.at(-1), [2, '2']);
    assert.deepEqual([...points.coordinates], [1,2,3,4,5,6,7,8,9]);
    const filteredGeometry = Geometry.last;
    filter.value = ''; filter.listeners.change();
    assert.equal(filteredGeometry.disposed, true);
    assert.equal(Geometry.last.attributes.position.array.length, 9);
    assert.deepEqual(changes.at(-1), [3, null]);
    dispose(); assert.deepEqual(filter.listeners, {});
  } finally { globalThis.document = oldDocument; globalThis.ResizeObserver = oldObserver; }
});
