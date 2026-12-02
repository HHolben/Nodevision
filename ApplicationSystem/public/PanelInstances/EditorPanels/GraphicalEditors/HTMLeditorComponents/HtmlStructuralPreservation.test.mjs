// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlStructuralPreservation.test.mjs
// This module checks semantic source retention through structural edits and repeated reparsing.

import assert from 'node:assert/strict';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';

const declaration = '<!DOCTYPE html PUBLIC "-//example//DTD sample//EN" "relative.dtd">';
const source = `${declaration}<html><head><link rel="stylesheet" href="css/app.css"><style>.x { background:url(../image.png) }</style></head><body>
<section data-widget="clock" data-custom="a&amp;b" onclick="run()"><p title="A&#13;B">before &amp; after&#13;end</p>
<script>window.example = "kept";</script><object data="relative.html"><embed src="movie.bin"></object>
<template><div data-widget-id="nested"><script>nested()</script></div></template><img src="images/a.png"></section><div id="destination"></div></body></html>`;
let model = createConfinedHtmlCanonical(source, 'preservation');
const elementChildren = node => node.childNodes.filter(child => child.nodeType === 1);
const [section, destination] = elementChildren(model.body);
const paragraph = elementChildren(section)[0], paragraphText = paragraph.childNodes[0];
const originalSection = model.canonical.idForNode(section), destinationId = model.canonical.idForNode(destination);
const textId = model.canonical.idForNode(paragraphText);
model.canonical.transact({ type: 'title', id: model.canonical.idForNode(paragraph), expected: 'A\rB', value: 'edited' }, () => {});
assert.equal(paragraphText.data, 'before & after\rend');
const copy = model.canonical.prepareStructure({ type: 'duplicate', id: originalSection });
model.canonical.transact({ type: 'attach', token: copy, parentId: destinationId, beforeId: null }, () => {});
const position = model.canonical.placement(originalSection);
model.canonical.transact({ type: 'move', id: originalSection, expected: position, parentId: destinationId, beforeId: copy.id }, () => {});
assert.equal(model.canonical.assertNode(textId), true);
for (let i = 0; i < 3; i++) {
  const html = model.canonical.html();
  assert.ok(html.startsWith(declaration));
  const next = createConfinedHtmlCanonical(html, `preservation-${i}`);
  const dest = elementChildren(next.body)[0], sections = elementChildren(dest);
  assert.equal(sections.length, 2);
  for (const preserved of sections) {
    const [p, script, object, template, image] = elementChildren(preserved);
    assert.equal(preserved.getAttribute('data-widget'), 'clock');
    assert.equal(preserved.getAttribute('data-custom'), 'a&b');
    assert.equal(preserved.getAttribute('onclick'), 'run()');
    assert.equal(p.getAttribute('title'), 'edited');
    assert.equal(p.childNodes[0].data, 'before & after\rend');
    assert.equal(script.childNodes[0].data, 'window.example = "kept";');
    assert.equal(object.getAttribute('data'), 'relative.html');
    assert.equal(object.childNodes[0].getAttribute('src'), 'movie.bin');
    assert.equal(template.content.childNodes[0].getAttribute('data-widget-id'), 'nested');
    assert.equal(template.content.childNodes[0].childNodes[0].childNodes[0].data, 'nested()');
    assert.equal(image.getAttribute('src'), 'images/a.png');
  }
  assert.match(html, /href="css\/app\.css"/);
  assert.match(html, /background:url\(\.\.\/image\.png\)/);
  model.dispose(); model = next;
}
model.dispose();
