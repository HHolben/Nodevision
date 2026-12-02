// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlConfinedCanonical.test.mjs
// This module tests real parser ownership and frame-independent initialization without browser resource APIs.

import assert from 'node:assert/strict';
import { createConfinedHtmlCanonical } from './HtmlConfinedCanonical.mjs';
import { createHtmlFrameDocument } from './HtmlFrameDocument.mjs';

const original = `<!doctype html><html lang="en"><head><link rel="stylesheet" href="https://example.test/a.css">
<style>@import url(https://example.test/b.css)</style><script>window.executed = true</script></head><body>
<p onclick="alert(1)" style="background: url(relative.png)">Hello &amp; goodbye</p><img src="https://example.test/i.png"><iframe srcdoc="<script>x()</script>"></iframe>
<object data="relative.html"><embed src="movie.bin"></object><template><script>nested()</script></template>
<svg><image href="https://example.test/a.svg"></image></svg><noscript><p>Fallback &amp; help</p></noscript></body></html>`;
const previousFetch = globalThis.fetch;
globalThis.fetch = () => { throw new Error('Canonical parsing attempted a network request'); };
const blockedNames = ['document', 'Image', 'XMLHttpRequest', 'WebSocket', 'Worker'];
const descriptors = new Map(blockedNames.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
for (const name of blockedNames) Object.defineProperty(globalThis, name, { configurable: true,
  get() { throw new Error(`Canonical parsing accessed the browser ${name} API`); } });
try {
  const model = createConfinedHtmlCanonical(original, 'document-one');
  const saved = model.canonical.html();
  for (const value of ['example.test/a.css', 'example.test/b.css', 'window.executed = true', 'onclick="alert(1)"',
    'example.test/i.png', 'srcdoc=', 'relative.html', 'movie.bin', 'nested()', 'example.test/a.svg']) assert.ok(saved.includes(value), value);
  const paragraph = model.body.childNodes.find(node => node.localName === 'p');
  const text = paragraph.childNodes[0];
  const id = model.canonical.idForNode(text);
  model.canonical.transact({ type: 'text', id, expected: 'Hello & goodbye', value: 'Changed & safe' }, () => {});
  assert.match(model.canonical.html(), /Changed &amp; safe/);
  assert.match(model.canonical.html(), /nested\(\)/);
  const template = model.body.childNodes.find(node => node.localName === 'template');
  assert.ok(model.canonical.idForNode(template.content.childNodes[0]));
  const noscript = model.body.childNodes.find(node => node.localName === 'noscript');
  assert.equal(noscript.childNodes[0].localName, 'p');
  assert.match(model.canonical.html(), /<noscript><p>Fallback &amp; help<\/p><\/noscript>/);
  const object = model.body.childNodes.find(node => node.localName === 'object');
  const objectId = model.canonical.idForNode(object), paragraphId = model.canonical.idForNode(paragraph);
  model.canonical.transact({ type: 'attribute', name: 'style', id: paragraphId, expected: 'background: url(relative.png)', value: 'background: url(relative.png); font-weight: bold;' }, () => {});
  const styleRoundTrip = createConfinedHtmlCanonical(model.canonical.html(), 'style-round-trip');
  assert.equal(styleRoundTrip.body.childNodes.find(node => node.localName === 'p').getAttribute('style'), 'background: url(relative.png); font-weight: bold;');
  assert.match(styleRoundTrip.canonical.html(), /onclick="alert\(1\)"/);
  assert.match(styleRoundTrip.canonical.html(), /window.executed = true/);
  assert.match(styleRoundTrip.canonical.html(), /<embed src="movie.bin">/);
  styleRoundTrip.dispose();
  const position = model.canonical.placement(objectId);
  assert.throws(() => model.canonical.transact({ type: 'reorder', id: objectId, expected: 'stale', value: paragraphId }, () => {}), /preimage/);
  assert.throws(() => model.canonical.transact({ type: 'reorder', id: objectId, value: paragraphId }, () => { throw Error('failed view'); }), /failed view/);
  assert.deepEqual(model.canonical.placement(objectId), position);
  model.canonical.transact({ type: 'reorder', id: objectId, expected: position.beforeId, value: paragraphId }, () => {});
  assert.ok(model.canonical.html().indexOf('<object') < model.canonical.html().indexOf('<p onclick='));
  assert.match(model.canonical.html(), /<embed src="movie.bin">/);
  assert.equal(model.canonical.idForNode(object), objectId);
  assert.throws(() => model.canonical.transact({ type: 'reorder', id: objectId, value: model.canonical.idForNode(template.content.childNodes[0]) }, () => {}), /invalid/);
  model.dispose();
  assert.throws(() => model.canonical.html(), /disposed/);
  assert.throws(() => createConfinedHtmlCanonical('<?php echo 1 ?>', 'invalid'), /source editor/);
  for (const declaration of ['<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://example.test/html4.dtd">',
    "<!doctype html SYSTEM 'relative.dtd'>", '<!DOCTYPE html PUBLIC "">']) {
    const legacy = createConfinedHtmlCanonical(`${declaration}<html><body>legacy</body></html>`, 'doctype');
    assert.ok(legacy.canonical.html().startsWith(declaration));
    const node = legacy.body.childNodes[0];
    legacy.canonical.transact({ type: 'text', id: legacy.canonical.idForNode(node), value: 'changed' }, () => {});
    assert.ok(legacy.canonical.html().startsWith(declaration));
    legacy.dispose();
  }
  const returns = createConfinedHtmlCanonical('<html><body><p title="a&#13;b">x&#13;y<textarea>c&#13;d</textarea></p></body></html>', 'returns');
  const reopened = createConfinedHtmlCanonical(returns.canonical.html(), 'reopened-returns');
  const reopenedParagraph = reopened.body.childNodes[0];
  assert.equal(reopenedParagraph.getAttribute('title'), 'a\rb');
  assert.equal(reopenedParagraph.childNodes[0].data, 'x\ry');
  assert.equal(reopenedParagraph.childNodes[1].childNodes[0].data, 'c\rd');
  returns.dispose(); reopened.dispose();
  for (const tag of ['pre', 'listing', 'textarea']) {
    const initial = createConfinedHtmlCanonical(`<${tag}>\n\nfirst&#13;second</${tag}>`, `initial-${tag}`);
    const element = initial.body.childNodes[0], text = element.childNodes[0];
    assert.equal(text.data, '\nfirst\rsecond');
    const id = initial.canonical.idForNode(text);
    initial.canonical.transact({ type: 'text', id, expected: text.data, value: '\nchanged' }, () => {});
    const edited = createConfinedHtmlCanonical(initial.canonical.html(), `edited-${tag}`);
    assert.equal(edited.body.childNodes[0].childNodes[0].data, '\nchanged');
    const unchanged = createConfinedHtmlCanonical(`<${tag}>\n\nfirst&#13;second</${tag}>`, `unchanged-${tag}`);
    const reopenedAgain = createConfinedHtmlCanonical(unchanged.canonical.html(), `reopened-${tag}`);
    assert.equal(reopenedAgain.body.childNodes[0].childNodes[0].data, '\nfirst\rsecond');
    for (const model of [initial, edited, unchanged, reopenedAgain]) model.dispose();
  }
  const commentFirst = createConfinedHtmlCanonical('<pre><!--first-->\ntext</pre>', 'comment-first');
  const commentReopened = createConfinedHtmlCanonical(commentFirst.canonical.html(), 'comment-reopened');
  assert.equal(commentReopened.body.childNodes[0].childNodes[1].data, '\ntext');
  commentFirst.dispose(); commentReopened.dispose();
} finally {
  globalThis.fetch = previousFetch;
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
  }
}

let started = false, parsedBeforeStart = false;
const failedSurface = {
  start() { started = true; throw Error('frame failed'); },
  assertCurrent() { throw Error('frame unavailable'); }
};
const session = createHtmlFrameDocument(failedSurface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'disk-revision',
  createCanonical(content) { parsedBeforeStart = !started; return createConfinedHtmlCanonical(content, 'frame-failure'); }
});
await assert.rejects(session.open(), /frame failed/);
assert.equal(parsedBeforeStart, true);
assert.match(session.recoveryHtml(), /example.test\/i.png/);
assert.equal(session.isDirty, false);
session.dispose();
assert.throws(() => session.recoveryHtml(), /No canonical/);

let rejectFrame;
const rejectedReady = new Promise((_resolve, reject) => { rejectFrame = reject; });
const loadingSurface = { ready: rejectedReady, start() { rejectFrame(Error('frame load rejected')); }, assertCurrent() {} };
const rejectedSession = createHtmlFrameDocument(loadingSurface, 'page.html', {
  request: async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(original) }),
  digest: async () => 'disk-revision', createCanonical: content => createConfinedHtmlCanonical(content, 'rejected-frame')
});
await assert.rejects(rejectedSession.open(), /frame load rejected/);
assert.match(rejectedSession.recoveryHtml(), /relative.html/);
rejectedSession.dispose();
