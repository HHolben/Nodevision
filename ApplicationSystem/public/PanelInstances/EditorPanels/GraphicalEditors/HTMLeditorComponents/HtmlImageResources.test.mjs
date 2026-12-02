// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageResources.test.mjs
// Verify capability lifetime, safe reference resolution and stale asynchronous response handling.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHtmlImageResources, notebookImageReference } from './HtmlImageResources.mjs';

const origin = 'http://nodevision.test';
test('image capabilities resolve only Notebook references and remain presentation-only', async () => {
  const calls = [];
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    if (options.method === 'DELETE') return { ok: true };
    return { ok: true, json: async () => ({ group: 'group-1', urls: ['/api/html-image-content/token-1', null, '/api/html-image-content/token-remote'] }) };
  };
  const resources = createHtmlImageResources('notes/deep/page.html', { request, origin });
  const refs = ['../é photo.svg?q=1#part', 'nested/missing.png', 'https://remote.test/a.png'];
  await resources.prepare(refs);
  assert.deepEqual(JSON.parse(calls[0].options.body).paths, ['notes/é photo.svg', 'notes/deep/nested/missing.png', 'https://remote.test/a.png']);
  assert.equal(resources.display(refs[0]), origin + '/api/html-image-content/token-1?q=1#part');
  assert.equal(resources.display(refs[1]), null);
  assert.equal(resources.display(refs[2]), origin + '/api/html-image-content/token-remote');
  assert.equal(resources.display('http://127.0.0.1:1234/private.png'), null);
  assert.equal(resources.display('http://nodevision.test:1234/private.png'), null);
  assert.equal(resources.display('https://remote.test@evil.example/image.png'), null);
  assert.equal(resources.display('javascript:alert(1)'), null);
  assert.equal(resources.display('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(resources.display('data:text/html,<script>'), null);
  assert.equal(resources.resolveSrcset('../é%20photo.svg 1x, nested/missing.png 2x'), origin + '/api/html-image-content/token-1 1x, data:, 2x');
  assert.equal(notebookImageReference('../../../private.png', 'notes/deep/page.html', origin), null);
  assert.equal(notebookImageReference('/api/private.png', 'notes/deep/page.html', origin), null);
  await resources.renew();
  assert.ok(calls.some(call => call.url === '/api/html-image-tickets/group-1/renew' && call.options.method === 'POST'));
  resources.dispose(); resources.dispose();
  assert.equal(calls.filter(call => call.options.method === 'DELETE').length, 1);
  assert.equal(resources.display(refs[0]), null);
});

test('responses arriving after disposal are released and cannot populate the resource cache', async () => {
  let finish;
  const calls = [];
  const request = (url, options = {}) => {
    calls.push({ url, options });
    if (options.method === 'DELETE') return Promise.resolve({ ok: true });
    return new Promise(resolve => { finish = () => resolve({ ok: true, json: async () => ({ group: 'late', urls: ['/api/html-image-content/stale'] }) }); });
  };
  const resources = createHtmlImageResources('page.html', { request, origin });
  const pending = resources.prepare(['a.png']);
  resources.dispose(); finish();
  await assert.rejects(pending, /disposed/);
  assert.equal(resources.display('a.png'), null);
  assert.ok(calls.some(call => call.url === '/api/html-image-tickets/late' && call.options.method === 'DELETE'));
});
