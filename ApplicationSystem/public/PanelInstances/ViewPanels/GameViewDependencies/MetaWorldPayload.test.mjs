// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/MetaWorldPayload.test.mjs
// Verify inert world JSON extraction and HTML document-order behavior.

import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMetaWorldPayload } from './MetaWorldPayload.mjs';

test('extracts only the first matching application/json script without interpreting markup', () => {
  const payload = '{"worldType":"NodevisionMetaWorld","value":"<img src=x>"}';
  assert.equal(extractMetaWorldPayload(`<img src="/private"><script id="nodevision-metaworld" type="application/json">${payload}</script>`), payload);
  assert.equal(extractMetaWorldPayload('<div id="nodevision-metaworld"></div><script id="nodevision-metaworld" type="application/json">{}</script>'), null);
  assert.equal(extractMetaWorldPayload('<script id="nodevision-metaworld" type="text/javascript">{}</script>'), null);
  assert.equal(extractMetaWorldPayload('<template><script id="nodevision-metaworld" type="application/json">{}</script></template>'), null);
});
