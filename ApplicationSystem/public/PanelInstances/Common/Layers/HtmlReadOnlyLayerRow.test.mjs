// Nodevision/ApplicationSystem/public/PanelInstances/Common/Layers/HtmlReadOnlyLayerRow.test.mjs
// This module checks that read-only HTML layer labels are text and cannot toggle authored elements.

import assert from 'node:assert/strict';
import { createLayerRow } from './htmlLayersContextParts/ElementFromNode.mjs';
import { htmlLayerDisplayName, isHtmlLayerElement } from './htmlLayerNames.mjs';
import { markHtmlEmbeddedPlaceholder } from '../../EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEmbeddedProjection.mjs';
class Element {
  constructor() { this.style = {}; this.dataset = {}; this.children = []; this.events = []; }
  append(...nodes) { this.children.push(...nodes); }
  addEventListener(type) { this.events.push(type); }
}
globalThis.document = { createElement: () => new Element() };
const authored = { hidden: false, tagName: 'DIV', getAttribute(name) { return name === 'data-layer-name' ? '<img src=x onerror=run()>' : null; },
  closest() { return null; }, ownerDocument: { querySelector() { return null; } } };
const row = createLayerRow({ el: authored, index: 0, active: false, readOnly: true, attachHandlers: false,
  win: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) }, onSelect() {} });
const [checkbox, label] = row.children;
assert.equal(checkbox.disabled, true); assert.deepEqual(checkbox.events, []);
assert.equal(label.textContent, '<img src=x onerror=run()>');
assert.equal(label.children.length, 0);
globalThis.Node = { ELEMENT_NODE: 1 };
const frameRoot = { __nvFrameReadOnlyLayers: Symbol('owner') };
const authoredDuplicateId = { id: 'wysiwyg', parentElement: frameRoot };
const placeholder = markHtmlEmbeddedPlaceholder({ nodeType: 1, tagName: 'SPAN', parentElement: authoredDuplicateId, closest: () => null }, 'object');
assert.equal(isHtmlLayerElement(placeholder), true);
assert.equal(htmlLayerDisplayName(placeholder), 'Embedded object (inactive)');
