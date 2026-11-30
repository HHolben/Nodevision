// Nodevision/ApplicationSystem/public/utils/documentRevision.test.mjs
// These tests exercise shared conflict choices and conditional replacement without changing real files. They verify that a second disk change is not converted into an unconditional overwrite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDocumentRevision } from './documentRevision.mjs';

// A user-authorized replacement must use the disk revision shown during the decision.
test('explicit replacement remains conditional and a second conflict is preserved', async t => {
  const savedFetch = globalThis.fetch, savedConfirm = globalThis.confirm;
  t.after(() => { globalThis.fetch = savedFetch; globalThis.confirm = savedConfirm; });
  const attempts = [], choices = [false, true, false, false];
  globalThis.confirm = () => choices.shift() ?? false;
  globalThis.fetch = async (url, options) => {
    if (url.startsWith('/api/fileCodeContent')) return Response.json({ revision: 'b'.repeat(64), content: 'external' });
    attempts.push(JSON.parse(options.body));
    return Response.json({ code: 'REVISION_CONFLICT' }, { status: 409 });
  };
  await assert.rejects(saveDocumentRevision({ path: 'note.txt', content: 'unsaved' }, 'a'.repeat(64)), { code: 'REVISION_CONFLICT' });
  assert.deepEqual(attempts.map(item => item.expectedSha256), ['a'.repeat(64), 'b'.repeat(64)]);
});

// Reload requires explicit confirmation and uses the snapshot returned with its revision.
test('reload uses the confirmed content and its matching revision', async t => {
  const savedFetch = globalThis.fetch, savedConfirm = globalThis.confirm;
  t.after(() => { globalThis.fetch = savedFetch; globalThis.confirm = savedConfirm; });
  const choices = [false, true]; let reloaded;
  globalThis.confirm = () => choices.shift() ?? false;
  globalThis.fetch = async url => url.startsWith('/api/fileCodeContent')
    ? Response.json({ revision: 'c'.repeat(64), content: 'current' })
    : Response.json({ code: 'REVISION_CONFLICT' }, { status: 409 });
  const result = await saveDocumentRevision({ path: 'note.txt', content: 'unsaved' }, 'a'.repeat(64), { onReload: data => { reloaded = data; } });
  assert.equal(result.reloaded, true);
  assert.deepEqual(reloaded, { revision: 'c'.repeat(64), content: 'current' });
});
