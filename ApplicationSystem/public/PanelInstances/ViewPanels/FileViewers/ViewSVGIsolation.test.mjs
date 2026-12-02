// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewSVGIsolation.test.mjs
// This module checks SVG viewer sandbox configuration and inspection lifecycle with injected DOM collaborators.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const stubs = {
  '../../EditorPanels/GraphicalEditors/ElementLayers.mjs': 'export function createElementLayers() { globalThis.svgTest.layers++; return { dispose() { globalThis.svgTest.disposed++; } }; }',
  '../../../SvgGeometry/ViewerSelection.mjs': 'export function installViewerSelection() { globalThis.svgTest.selected++; }',
  '../../Common/Layers/svgLayersContext.mjs': 'export function svgContextPath(value) { return value; }',
  '/panels/documentFrameZoom.mjs': 'export function installDocumentFrameZoom() { globalThis.svgTest.zoom++; return () => { globalThis.svgTest.released++; }; }'
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith('/ViewSVG.mjs') && stubs[specifier]) {
    return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  }
  return nextResolve(specifier, context);
} });
globalThis.svgTest = { layers: 0, disposed: 0, selected: 0, zoom: 0, released: 0 };
globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
globalThis.window = { NodevisionState: {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
const { renderFile } = await import('./ViewSVG.mjs');
const attributes = new Map();
const events = new Map();
const frame = {
  style: {}, contentDocument: { documentElement: { localName: 'svg' } },
  setAttribute(name, value) { attributes.set(name, value); },
  addEventListener(name, listener) { events.set(name, listener); },
  removeEventListener(name, listener) { if (events.get(name) === listener) events.delete(name); },
  set src(value) { assert.equal(attributes.get('sandbox'), 'allow-same-origin'); this.url = value; }
};
const panel = { dataset: {}, contains: () => true };
await renderFile('drawings/example.svg', panel, frame, '/Notebook');
assert.equal(frame.url, '/Notebook/drawings/example.svg');
assert.doesNotMatch(attributes.get('sandbox'), /allow-scripts/);
events.get('load')();
assert.equal(svgTest.layers, 1);
assert.equal(svgTest.selected, 1);
assert.equal(svgTest.zoom, 1);
assert.equal(panel.__nvSvgViewLayersContext.svgRoot, frame.contentDocument.documentElement);
panel._dispose();
assert.equal(svgTest.disposed, 1);
assert.equal(svgTest.released, 1);
assert.equal(events.has('load'), false);
