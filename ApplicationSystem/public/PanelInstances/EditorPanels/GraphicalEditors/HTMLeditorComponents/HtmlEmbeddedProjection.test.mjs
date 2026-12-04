// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEmbeddedProjection.test.mjs
// This module tests reversible embedded-document projection and lifecycle using detached DOM test doubles.

import assert from 'node:assert/strict';
import { createHtmlEmbeddedProjection, htmlEmbeddedPlaceholderKind } from './HtmlEmbeddedProjection.mjs';
import { isHtmlLayerElement, htmlLayerDisplayName } from '../../../Common/Layers/htmlLayerNames.mjs';

class Element {
  constructor(name, attributes = {}, children = []) {
    this.nodeType = 1; this.localName = name; this.attributes = { ...attributes };
    this.children = children; this.textContent = '';
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  cloneNode() {
    const copy = new Element(this.localName, this.attributes, this.children.map(child => child.cloneNode(true)));
    copy.textContent = this.textContent; return copy;
  }
  replaceWith(next) { this.replacement = next; }
}

const owner = { defaultView: { crypto: { randomUUID: () => 'fixture-id' } }, createElement: name => new Element(name) };
const projection = createHtmlEmbeddedProjection(owner);
const script = new Element('script', { type: 'module' });
script.textContent = 'parent.example = "authored";';
const source = new Element('object', { data: 'child.html', onload: 'run()', type: 'text/html', 'data-widget': 'score' }, [
  script, new Element('embed', { src: 'nested.svg' }),
  new Element('iframe', { srcdoc: '<script>run()</script>', sandbox: 'allow-scripts' })
]);
const before = JSON.stringify(source);
const placeholder = projection.project(source);
assert.equal(placeholder.localName, 'span');
assert.equal(htmlEmbeddedPlaceholderKind(placeholder), 'object');
globalThis.Node ||= { ELEMENT_NODE: 1 };
placeholder.closest = () => null;
assert.equal(isHtmlLayerElement(placeholder), false, 'legacy editable Layers does not expose a presentation-only placeholder');
placeholder.parentElement = { __nvFrameReadOnlyLayers: true, parentElement: null };
assert.equal(isHtmlLayerElement(placeholder), true);
assert.equal(htmlLayerDisplayName(placeholder), 'Embedded object (inactive)');
assert.equal(placeholder.getAttribute('contenteditable'), 'false');
assert.equal(placeholder.getAttribute('role'), 'note');
assert.equal(projection.isPrivateAttribute('data-nv-embedded-fixture-id'), true);
assert.equal(projection.isPrivateAttribute('data-widget'), false);
assert.equal(placeholder.textContent, '[Embedded object content is inactive in the editor]');
assert.equal(JSON.stringify(source), before);
assert.equal(projection.project(new Element('iframe')), null);
assert.equal(projection.project({ nodeType: 3 }), null);
const custom = new Element('nv-widget'); custom.namespaceURI = 'http://www.w3.org/1999/xhtml';
assert.equal(projection.project(custom).textContent, '[Custom nv-widget content is inactive in the editor]');
const customized = new Element('p', { is: 'nv-paragraph' }); customized.namespaceURI = 'http://www.w3.org/1999/xhtml';
assert.equal(projection.project(customized).textContent, '[Custom p content is inactive in the editor]');

const clone = placeholder.cloneNode(true);
const root = { querySelectorAll: selector => {
  assert.equal(selector, '[data-nv-embedded-fixture-id]'); return [placeholder, clone];
} };
projection.restore(root);
assert.equal(JSON.stringify(placeholder.replacement), before);
assert.equal(JSON.stringify(clone.replacement), before);
assert.notEqual(placeholder.replacement, clone.replacement);
assert.equal(projection.project(new Element('embed', { src: 'sound.html' })).localName, 'span');
projection.reset();
assert.throws(() => projection.restore(root), /stale or invalid/);
const afterReset = projection.project(new Element('object'));
assert.notEqual(afterReset.getAttribute('data-nv-embedded-fixture-id'), placeholder.getAttribute('data-nv-embedded-fixture-id'));
projection.dispose(); projection.dispose();
assert.throws(() => projection.project(source), /disposed/);
assert.throws(() => projection.restore(root), /disposed/);
