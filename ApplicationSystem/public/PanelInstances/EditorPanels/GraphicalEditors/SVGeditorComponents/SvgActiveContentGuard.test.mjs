// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SVGeditorComponents/SvgActiveContentGuard.test.mjs
// This test verifies refusal of known active SVG constructs before application DOM import.

import test from 'node:test';
import assert from 'node:assert/strict';
import { assertNoSvgActiveContent } from './SvgActiveContentGuard.mjs';

const element = (localName, attributes = [], children = [], namespaceURI = 'http://www.w3.org/2000/svg') => ({
  nodeType: 1, localName, namespaceURI, attributes: attributes.map(name => ({ localName: name })), childNodes: children
});

test('ordinary SVG shapes, gradients and text remain supported', () => {
  const root = element('svg', ['viewBox'], [element('defs', [], [element('linearGradient')]), element('rect', ['fill']), element('text')]);
  assert.doesNotThrow(() => assertNoSvgActiveContent(root));
});

test('executable or HTML descendants and event attributes are refused at any depth', () => {
  for (const name of ['script', 'style', 'foreignObject', 'animate', 'animateColor', 'animateMotion', 'animateTransform', 'set', 'discard']) {
    assert.throws(() => assertNoSvgActiveContent(element('svg', [], [element('g', [], [element(name)])])), /cannot safely open/);
  }
  assert.throws(() => assertNoSvgActiveContent(element('svg', ['onload'])), /event handlers/);
  assert.throws(() => assertNoSvgActiveContent(element('svg', [], [element('image', ['ONERROR'])])), /event handlers/);
  assert.throws(() => assertNoSvgActiveContent(element('svg', [], [element('x-probe', [], [], 'http://www.w3.org/1999/xhtml')])), /active content/);
  const link = element('a'); link.attributes = [{ localName: 'href', value: 'java\nscript:alert(1)' }];
  assert.throws(() => assertNoSvgActiveContent(element('svg', [], [link])), /script URL/);
  link.attributes = [{ localName: 'href', value: 'https://example.org/' }];
  assert.throws(() => assertNoSvgActiveContent(element('svg', [], [link])), /contains a link/);
});
