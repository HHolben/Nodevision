// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageReferences.test.mjs
// Exercise responsive image resolution and preservation through the legacy editor hydration path.

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { resolveImageCandidate, resolveImageSrcset } from './HtmlImageReferences.mjs';
import { createHtmlSourceProvenance } from './HtmlSourceProvenance.mjs';

test('responsive image candidates resolve relative to the Notebook document', () => {
  const path = 'notes/deep/page.html';
  assert.equal(resolveImageCandidate('../shared/été 1.png?v=2#icon', path), '/Notebook/notes/shared/%C3%A9t%C3%A9%201.png?v=2#icon');
  assert.equal(resolveImageCandidate('../../../../private.png', path), '../../../../private.png');
  assert.equal(resolveImageCandidate('/api/private', path), '/api/private');
  assert.equal(resolveImageCandidate('https://example.org/image.png', path), 'https://example.org/image.png');
  const authored = 'small.png 1x, nested/é.png 2x, data:image/png;base64,AAAA 3x';
  assert.equal(resolveImageSrcset(authored, path), '/Notebook/notes/deep/small.png 1x, /Notebook/notes/deep/nested/%C3%A9.png 2x, data:image/png;base64,AAAA 3x');
  assert.equal(resolveImageSrcset('one.png, two.png,', path), '/Notebook/notes/deep/one.png, /Notebook/notes/deep/two.png,');
});

test('legacy editor hydrates image and picture candidates while retaining source values', async () => {
  class Element {
    constructor(attributes) { this.values = new Map(Object.entries(attributes)); this.isConnected = true; }
    get attributes() { return [...this.values].map(([name, value]) => ({ name, value })); }
    hasAttributes() { return this.values.size > 0; }
    getAttribute(name) { return this.values.get(name) ?? null; }
    setAttribute(name, value) { this.values.set(name, value); }
    removeAttribute(name) { this.values.delete(name); }
    clone() { return new Element(Object.fromEntries(this.values)); }
  }
  class Image extends Element {}
  globalThis.HTMLImageElement = Image;
  globalThis.window = { location: { origin: 'http://localhost' }, NodevisionState: {} };
  registerHooks({ resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes('/HTMLeditorImplParts/') && specifier === './MakeLayoutCanvasResizable.mjs') {
      const code = 'export const normalizePath=x=>x,stripQueryAndHash=x=>x.split(/[?#]/)[0],normalizeNotebookPathInput=x=>x.replace(/^\\/Notebook\\//,""),dirname=x=>x.split("/").slice(0,-1).join("/"),resolveRelativePath=(a,b)=>a+"/"+b';
      return { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true };
    }
    if (context.parentURL?.includes('/HTMLeditorImplParts/') && specifier === './EnsureHTMLLayoutStyles.mjs') {
      return { url: 'data:text/javascript,export const NOTEBOOK_PREFIX="/Notebook/"', shortCircuit: true };
    }
    if (context.parentURL?.endsWith('/IsVirtualEditorPath.mjs') && specifier === './GetNotebookPathFromSourceInput.mjs') {
      return { url: 'data:text/javascript,export const mimeTypeFromImageFilename=()=>"image/png"', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  } });
  const { hydrateEditorImages } = await import('./HTMLeditorImplParts/IsVirtualEditorPath.mjs');
  const image = new Image({ src: '../été.svg#part', srcset: 'small.png 1x, ../large.png 2x' });
  const source = new Element({ srcset: 'nested/photo.webp 1x, ../photo.webp 2x' });
  const root = { querySelectorAll: selector => selector === 'img' ? [image] : selector === '*' ? [image, source] : [source] };
  const provenance = createHtmlSourceProvenance(root);
  root.__nvSourceProvenance = provenance;
  provenance.capture();
  image.parentElement = source.parentElement = root;
  await hydrateEditorImages(root, 'notes/deep/page.html');
  assert.equal(image.getAttribute('src'), '/Notebook/notes/%C3%A9t%C3%A9.svg#part');
  assert.equal(image.getAttribute('srcset'), '/Notebook/notes/deep/small.png 1x, /Notebook/notes/large.png 2x');
  assert.equal(source.getAttribute('srcset'), '/Notebook/notes/deep/nested/photo.webp 1x, /Notebook/notes/photo.webp 2x');
  assert.equal(provenance.sourceAttribute(image, 'src'), '../été.svg#part');
  assert.equal(provenance.sourceAttribute(image, 'srcset'), 'small.png 1x, ../large.png 2x');
  await hydrateEditorImages(root, 'notes/deep/page.html');
  assert.equal(provenance.sourceAttribute(source, 'srcset'), 'nested/photo.webp 1x, ../photo.webp 2x');
  const savedImage = image.clone(), savedSource = source.clone();
  provenance.clean({ querySelectorAll: () => [savedImage, savedSource] });
  assert.equal(savedImage.getAttribute('src'), '../été.svg#part');
  assert.equal(savedImage.getAttribute('srcset'), 'small.png 1x, ../large.png 2x');
  assert.equal(savedSource.getAttribute('srcset'), 'nested/photo.webp 1x, ../photo.webp 2x');
  provenance.dispose();
});
