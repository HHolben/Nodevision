// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryControls.test.mjs
// This test exercises World Map image registration, layer editing and capture cleanup with a deterministic simulated DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendImageryRegistration } from './ImageryRegistrationControls.mjs';
import { appendImageryLayerControls } from './ImageryLayerControls.mjs';
import { createTerrainFrame } from '../Geographic/TerrainFrame.mjs';

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.style = {}; this.listeners = new Map(); this.value = ''; }
  append(...nodes) { for (const node of nodes) { this.children.push(node); if (this.tagName === 'select' && !this.value) this.value = node.value; } }
  replaceChildren(...nodes) { this.children = []; this.value = ''; this.append(...nodes); }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
  removeEventListener(type, listener) { if (this.listeners.get(type) === listener) this.listeners.delete(type); }
  getBoundingClientRect() { return {left: 0, top: 0, width: this.width, height: this.height}; }
  getContext() { return {clearRect() {}, drawImage() {}, fillRect() {}}; }
  remove() { this.removed = true; }
}
function find(root, predicate) {
  if (predicate(root)) return root;
  for (const child of root.children || []) { const match = find(child, predicate); if (match) return match; }
  return null;
}
const click = (root, text) => find(root, element => element.textContent === text).onclick();
const point = (element, x, y) => {
  let stopped = false;
  element.listeners.get('pointerdown')?.({clientX:x, clientY:y, preventDefault() {}, stopImmediatePropagation() { stopped = true; }});
  return stopped;
};

test('paired clicks persist imagery, control display and release owned listeners', () => {
  const originalDocument = globalThis.document;
  globalThis.document = {createElement: tag => new Element(tag)};
  try {
    const host = new Element('host'), canvas = new Element('canvas'); canvas.width = 640; canvas.height = 480;
    const root = {uuid:'terrain', position:{x:0,z:0}, userData:{terrainRuntime:{definition:{worldMap:{version:1,operations:[],biomes:[],wildlife:[]}}}}};
    const image = {naturalWidth:100,naturalHeight:100};
    const options = {host, mapCanvas:canvas, view:{x:0,z:0,width:640,height:480,metresPerPixel:1}, terrain:() => root, commit:(_, map) => {root.userData.terrainRuntime.definition.worldMap = map;}, redraw() {}, createImage:() => image, makeId:() => 'test-image'};
    const registration = appendImageryRegistration(options);
    const layers = appendImageryLayerControls({...options, realign: layer => registration.realign(layer)});
    find(host, node => node['aria-label'] === 'Image /Notebook/ path').value = '/Notebook/old.png';
    find(host, node => node['aria-label'] === 'Acquisition date (YYYY or YYYY-MM-DD)').value = '2011';
    click(host, 'Load image'); image.onload();
    const preview = find(host, node => node['aria-label'] === 'Image control-point preview');
    assert.equal(point(canvas, 0, 0), false);
    for (const [sx, sy, mx, my] of [[40,0,330,260],[280,0,380,260],[40,240,330,310]]) {
      point(preview, sx, sy); assert.equal(point(canvas, mx, my), true);
    }
    click(host, 'Preview alignment');
    assert.ok(registration.getPreview(root));
    assert.equal(root.userData.terrainRuntime.definition.worldMap.imageryLayers, undefined);
    click(host, 'Add / save registered layer');
    assert.equal(registration.getPreview(root), null);
    let saved = root.userData.terrainRuntime.definition.worldMap.imageryLayers[0];
    assert.equal(saved.path, '/Notebook/old.png'); assert.equal(saved.acquisitionDate, '2011');
    assert.ok(saved.registration.rms < 1e-8);
    click(host, 'Refresh imagery');
    find(host, node => node['aria-label'] === 'Imagery opacity').value = '.4';
    click(host, 'Set opacity'); click(host, 'Show / hide');
    saved = root.userData.terrainRuntime.definition.worldMap.imageryLayers[0];
    assert.equal(saved.opacity, .4); assert.equal(saved.visible, false);
    click(host, 'Realign selected'); image.onload();
    click(host, 'Remove last pair');
    point(preview, 40, 240); assert.equal(point(canvas, 330, 310), true);
    click(host, 'Add / save registered layer');
    saved = root.userData.terrainRuntime.definition.worldMap.imageryLayers[0];
    assert.equal(saved.opacity, .4); assert.equal(saved.visible, false);
    assert.equal(root.userData.terrainRuntime.definition.worldMap.imageryLayers.length, 1);
    click(host, 'Realign selected'); image.onload();
    root.userData.terrainRuntime.definition.worldMap.imageryLayers[0].notes = 'Changed elsewhere';
    click(host, 'Add / save registered layer');
    assert.equal(root.userData.terrainRuntime.definition.worldMap.imageryLayers[0].notes, 'Changed elsewhere');
    assert.ok(find(host, node => /Layer changed since editing began/.test(node.textContent || '')));
    registration.dispose(); layers.dispose();
    assert.equal(canvas.listeners.has('pointerdown'), false); assert.equal(image.src, '');
  } finally { globalThis.document = originalDocument; }
});


test('projected bounds create a declared matching-frame layer without invented CRS conversion', () => {
  const originalDocument = globalThis.document;
  globalThis.document = {createElement: tag => new Element(tag)};
  try {
    const host = new Element('host'), canvas = new Element('canvas'); canvas.width = 640; canvas.height = 480;
    const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
    const root = {uuid:'terrain', position:{x:0,z:0}, userData:{terrainRuntime:{generator:{terrainSampler:{coordinateFrame:frame}},definition:{worldMap:{version:1,operations:[],biomes:[],wildlife:[]}}}}};
    const image = {naturalWidth:100,naturalHeight:100};
    const registration = appendImageryRegistration({host,mapCanvas:canvas,view:{x:0,z:0,width:640,height:480,metresPerPixel:1},terrain:() => root,commit:(_, map) => {root.userData.terrainRuntime.definition.worldMap = map;},redraw() {},createImage:() => image,makeId:() => 'projected'});
    find(host, node => node['aria-label'] === 'Image /Notebook/ path').value = '/Notebook/map.png';
    click(host, 'Load image'); image.onload();
    find(host, node => node['aria-label'] === 'Image projected CRS').value = 'EPSG:26917';
    for (const [name, value] of [['West','410000'],['South','4010900'],['East','410100'],['North','4011000']]) find(host, node => node['aria-label'] === `Image projected ${name}`).value = value;
    root.rotation = {x:0,y:.2,z:0};
    click(host, 'Use projected image bounds');
    assert.ok(find(host, node => /require an unrotated terrain/.test(node.textContent || '')));
    root.rotation.y = 0;
    click(host, 'Use projected image bounds'); click(host, 'Preview alignment'); click(host, 'Add / save registered layer');
    const layer = root.userData.terrainRuntime.definition.worldMap.imageryLayers[0];
    assert.deepEqual(layer.sourceGeoreference, {projectedCrs:'EPSG:26917',bounds:[410000,4010900,410100,4011000],orientation:'north-up',method:'declared'});
    assert.deepEqual(layer.controls.map(point => point.target), [[0,0],[100,0],[0,100],[100,100]]);
    registration.dispose();
  } finally { globalThis.document = originalDocument; }
});

test('matching GeoTIFF metadata is used for the unsaved alignment', async () => {
  const originalDocument = globalThis.document, createUrl = URL.createObjectURL, revokeUrl = URL.revokeObjectURL;
  globalThis.document = {createElement: tag => new Element(tag)};
  URL.createObjectURL = () => 'blob:synthetic';
  URL.revokeObjectURL = () => {};
  try {
    const host = new Element('host'), canvas = new Element('canvas'); canvas.width = 640; canvas.height = 480;
    const frame = createTerrainFrame({version:3,projection:'EPSG:26917',geographicCrs:'EPSG:4269',origin:[410000,4011000],horizontalScale:1,verticalExaggeration:1,verticalOffset:0});
    const root = {uuid:'terrain', position:{x:0,z:0}, userData:{terrainRuntime:{generator:{terrainSampler:{coordinateFrame:frame}},definition:{worldMap:{version:1,operations:[],biomes:[],wildlife:[]}}}}};
    const image = {naturalWidth:100,naturalHeight:100};
    const metadata = {projectedCrs:'EPSG:26917',bounds:[410000,4010900,410100,4011000],orientation:'north-up'};
    const registration = appendImageryRegistration({host,mapCanvas:canvas,view:{x:0,z:0,width:640,height:480,metresPerPixel:1},terrain:() => root,commit:(_, map) => {root.userData.terrainRuntime.definition.worldMap = map;},redraw() {},createImage:() => image,makeId:() => 'geotiff',loadGeoTiff:async () => ({blob:new Blob(['image']),metadata})});
    find(host, node => node['aria-label'] === 'Image /Notebook/ path').value = '/Notebook/photo.tif';
    click(host, 'Load image');
    await Promise.resolve();
    image.onload();
    click(host, 'Preview alignment');
    assert.deepEqual(registration.getPreview(root).sourceGeoreference, {...metadata,method:'embedded'});
    click(host, 'Add / save registered layer');
    assert.deepEqual(root.userData.terrainRuntime.definition.worldMap.imageryLayers[0].sourceGeoreference, {...metadata,method:'embedded'});
    registration.dispose();
  } finally { globalThis.document = originalDocument; URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl; }
});

test('editing an image path invalidates an outstanding preview load', () => {
  const originalDocument = globalThis.document;
  globalThis.document = {createElement: tag => new Element(tag)};
  try {
    const host = new Element('host'), canvas = new Element('canvas'), root = {uuid:'terrain'};
    const image = {naturalWidth:100,naturalHeight:100};
    const registration = appendImageryRegistration({host,mapCanvas:canvas,view:{},terrain:() => root,commit() {},redraw() {},createImage:() => image});
    const path = find(host, node => node['aria-label'] === 'Image /Notebook/ path');
    path.value = '/Notebook/old.png';
    click(host, 'Load image');
    const late = image.onload;
    path.value = '/Notebook/new.png';
    path.listeners.get('input')();
    late();
    assert.equal(image.src, '');
    assert.equal(registration.getPreview(root), null);
    assert.ok(find(host, node => /Source changed; load/.test(node.textContent || '')));
    registration.dispose();
  } finally { globalThis.document = originalDocument; }
});
