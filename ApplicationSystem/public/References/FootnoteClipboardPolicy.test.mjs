// Nodevision/ApplicationSystem/public/References/FootnoteClipboardPolicy.test.mjs
// Verify footnote paste checks authored markup before browser parsing.

import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectFootnoteClipboard } from './FootnoteClipboardPolicy.mjs';

test('ordinary footnote markup is accepted and unrelated clipboard content is left alone', () => {
  assert.equal(inspectFootnoteClipboard('<p><sup><a role="doc-noteref" href="#fn-1">1</a></sup></p>'), 'safe');
  assert.equal(inspectFootnoteClipboard('<section class="nv-footnotes"><ol><li role="doc-footnote"><em>note</em></li></ol></section>'), 'safe');
  assert.equal(inspectFootnoteClipboard('<img src="/anything">'), 'none');
});

test('active, custom, resource-loading and script-URL footnote content is refused', () => {
  const note = '<a role="doc-noteref" href="#fn-1">1</a>';
  for (const extra of ['<img src="/private">', '<iframe src="/private"></iframe>', '<svg></svg>', '<x-probe></x-probe>',
    '<p is="custom-p">text</p>', '<b onclick="run()">x</b>', '<span style="background:url(/private)">x</span>',
    '<a href="java&#10;script:run()">x</a>', '<script>run()</script>']) {
    assert.equal(inspectFootnoteClipboard(note + extra), 'unsupported');
  }
});
