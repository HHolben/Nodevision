// Nodevision/ApplicationSystem/public/PanelInstances/InfoPanels/SVGLayersHtmlProvider.test.mjs
// This module tests that the shared Layers panel refreshes and cleans up when its HTML provider changes.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/WaveformLayerRegistry.mjs')) return { url: 'data:text/javascript,export const activeWaveformProvider = () => null;', shortCircuit: true };
  if (specifier.endsWith('/svgLayersContext.mjs') || specifier === './svgLayersContext.mjs') return { url: 'data:text/javascript,export const getActiveSvgLayersContext = () => null;', shortCircuit: true };
  return next(specifier, context);
} });
class Element {
  constructor() { this.style = {}; this.children = []; this.isConnected = true; this.textContent = ''; }
  appendChild(child) { this.children.push(child); return child; }
  set innerHTML(value) { if (!value) this.children = []; }
  addEventListener() {}
}
const listeners = new Map();
globalThis.document = { createElement: () => new Element() };
globalThis.window = { NodevisionState: {}, addEventListener(type, handler) { const list = listeners.get(type) || new Set(); list.add(handler); listeners.set(type, list); },
  removeEventListener(type, handler) { listeners.get(type)?.delete(handler); },
  dispatch(type) { for (const handler of [...(listeners.get(type) || [])]) handler(); } };
const { setupPanel } = await import('./SVGLayersPanel.mjs');
const panel = new Element(); await setupPanel(panel);
let attached = 0, detached = 0;
const provider = name => ({ title: name, attachHost() { attached++; return () => { detached++; }; } });
window.HTMLLayersContext = provider('first'); window.dispatch('nv-html-layers-provider-changed');
assert.equal(attached, 1);
window.HTMLLayersContext = provider('second'); window.dispatch('nv-html-layers-provider-changed');
assert.equal(attached, 2); assert.equal(detached, 1);
window.HTMLLayersContext = null; window.dispatch('nv-html-layers-provider-changed');
assert.equal(detached, 2);
panel.__nvCleanupLayersPanel();
window.HTMLLayersContext = provider('late'); window.dispatch('nv-html-layers-provider-changed');
assert.equal(attached, 2);
