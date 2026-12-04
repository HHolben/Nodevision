// Nodevision/ApplicationSystem/public/MetaWorld/WorldDocumentDraftsInert.test.mjs
// Verify world draft inspection does not invoke a browser HTML parser on authored content.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readEmbeddedWorld } from './WorldDocumentDrafts.mjs';

test('inert extraction preserves preferred script selection and JSON comments', () => {
  const html = '<img src="/private"><script type="application/json">{"other":true}</script>' +
    '<script id="nodevision-metaworld">{/* note */"url":"https://example.test/a//b"}</script>';
  assert.deepEqual(readEmbeddedWorld(html), { url: 'https://example.test/a//b' });
  assert.deepEqual(readEmbeddedWorld('<script data-nodevision-meta-world>{"objects":[]}</script>'), { objects: [] });
  assert.equal(readEmbeddedWorld('<template><script type="application/json">{}</script></template>'), null);
  assert.throws(() => readEmbeddedWorld('<script id="nodevision-metaworld">{broken}</script>'), /unreadable/);
});
