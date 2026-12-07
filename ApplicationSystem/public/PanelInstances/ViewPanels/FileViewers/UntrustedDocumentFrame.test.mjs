// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/UntrustedDocumentFrame.test.mjs
// This module tests frame configuration and HTML viewer navigation without claiming browser isolation verification.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { restrictDocumentFrame } from './UntrustedDocumentFrame.mjs';

function frameFixture() {
  const attributes = new Map();
  const events = new Map();
  const frame = {
    style: {}, contentDocument: null,
    setAttribute(name, value) { attributes.set(name, value); },
    removeAttribute(name) { attributes.delete(name); },
    addEventListener(name, handler) { if (!events.has(name)) events.set(name, new Set()); events.get(name).add(handler); },
    removeEventListener(name, handler) { events.get(name)?.delete(handler); if (!events.get(name)?.size) events.delete(name); },
    set src(value) { assert.ok(['allow-scripts', 'allow-same-origin'].includes(attributes.get('sandbox'))); this.url = value; },
    set srcdoc(value) { assert.ok(['allow-scripts', 'allow-same-origin'].includes(attributes.get('sandbox'))); this.documentText = value; }
  };
  return { frame, attributes, events };
}

const first = frameFixture();
restrictDocumentFrame(first.frame);
assert.equal(first.attributes.get('sandbox'), 'allow-scripts');
assert.match(first.attributes.get('allow'), /microphone 'none'/);
assert.doesNotMatch(first.attributes.get('sandbox'), /allow-same-origin|allow-top-navigation|allow-forms/);

globalThis.window = { activeCell: { contains: () => false }, addEventListener() {} };
globalThis.location = { origin: 'http://localhost' };
const requests = [];
let documentPolicy = null;
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url, options });
  if (url === '/api/html-image-tickets') return { ok: true, json: async () => ({ group: 'group', urls: ['/api/html-image-content/token'] }) };
  if (url === '/api/html-image-previews') return { ok: true, json: async () => ({ id: 'preview' }) };
  if (options.method === 'DELETE') return { ok: true };
  return { ok: true, headers: { get: () => documentPolicy }, text: async () => '<html><head></head><body><img src="image.png"></body></html>' };
};
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === './HtmlViewerNavigationBridge.mjs' && context.parentURL.endsWith('/ViewHTML.mjs')) {
    return { url: 'data:text/javascript,export function mountExecutableLinkConfirmation() { return () => {}; }', shortCircuit: true };
  }
  if (specifier === '/panels/createToolbar.mjs' && context.parentURL.endsWith('/ViewHTML.mjs')) {
    return { url: 'data:text/javascript,export function updateToolbarState() {}', shortCircuit: true };
  }
  return nextResolve(specifier, context);
} });
const { renderFile } = await import('./ViewHTML.mjs');
const panel = { contains: () => true, closest: () => null };
documentPolicy = 'sandbox allow-scripts';
const normal = frameFixture();
await renderFile('folder/page.html', panel, normal.frame, '/Notebook', { background: true });
assert.equal(requests[0].url, '/Notebook/folder/page.html');
assert.equal(normal.frame.url, '/Notebook/folder/page.html?__nv_html_preview=preview');
assert.equal(normal.attributes.get('sandbox'), 'allow-same-origin');
assert.equal(JSON.parse(requests.find(entry => entry.url === '/api/html-image-previews').options.body).passive, true);
assert.match(JSON.parse(requests.find(entry => entry.url === '/api/html-image-previews').options.body).html, /src="http:\/\/localhost\/api\/html-image-content\/token"/);
assert.equal(normal.events.has('load'), true);
for (const listener of normal.events.get('load')) listener();
for (const listener of normal.events.get('load')) listener();
assert.ok(requests.some(entry => entry.url === '/api/html-image-previews/preview' && entry.options.method === 'DELETE'));
panel._dispose();
assert.equal(normal.events.has('load'), false);
documentPolicy = "sandbox allow-scripts, default-src 'none'";
const additional = frameFixture(), previousError = console.error;
console.error = () => {};
try { await renderFile('folder/page.html', panel, additional.frame, '/Notebook', { background: true }); }
finally { console.error = previousError; }
assert.match(additional.frame.documentText, /Error loading document/);
panel._dispose();
documentPolicy = null;
const encoded = frameFixture();
await renderFile('/Notebook/notes/é #1/page #2.html', panel, encoded.frame, '/Notebook', { background: true });
assert.ok(requests.some(entry => entry.url === '/Notebook/notes/%C3%A9%20%231/page%20%232.html'));
panel._dispose();
const live = frameFixture();
await renderFile('folder/page.html', panel, live.frame, '/Notebook', { background: true, liveContent: { content: '<p>Preview</p>' } });
let liveHtml = JSON.parse(requests.filter(entry => entry.url === '/api/html-image-previews').at(-1).options.body).html;
assert.match(liveHtml, /<base href="http:\/\/localhost\/Notebook\/folder\/page.html">/);
assert.match(liveHtml, /<p>Preview<\/p>/);
panel._dispose();
const liveEncoded = frameFixture();
await renderFile('/Notebook/notes/é #1/page.html', panel, liveEncoded.frame, '/Notebook', { background: true, liveContent: { content: '<p>Preview</p>' } });
liveHtml = JSON.parse(requests.filter(entry => entry.url === '/api/html-image-previews').at(-1).options.body).html;
assert.match(liveHtml, /<base href="http:\/\/localhost\/Notebook\/notes\/%C3%A9%20%231\/page.html">/);
panel._dispose();
