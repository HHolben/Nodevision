// Nodevision/ApplicationSystem/public/utils/documentRevision.test.mjs
// These tests exercise shared conflict choices and conditional replacement without changing real files. They verify that a second disk change is not converted into an unconditional overwrite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveDocumentRevision } from './documentRevision.mjs';

test('editor saves require a valid loaded revision or an explicit absent destination', async () => {
  const attempts = [];
  const request = async (url, options) => { attempts.push(JSON.parse(options.body)); return Response.json({ success:true }); };
  const payload = { path:'note.txt', sourcePath:'note.txt', content:'editor snapshot' };
  for (const revision of [undefined, '', 'not-a-hash', 'A'.repeat(64), false, 0]) {
    await assert.rejects(saveDocumentRevision(payload, revision, { request }), /revision/i);
  }
  assert.equal(attempts.length, 0, 'invalid editor revisions never reach the persistence endpoint');
  await saveDocumentRevision(payload, 'a'.repeat(64), { request });
  await saveDocumentRevision({ path:'new.txt', content:'new document' }, null, { request });
  assert.deepEqual(attempts.map(item => item.expectedSha256), ['a'.repeat(64), null]);
});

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

test('a replaced editor cannot open conflict prompts after an in-flight response', async t => {
  const savedFetch = globalThis.fetch, savedConfirm = globalThis.confirm;
  t.after(() => { globalThis.fetch = savedFetch; globalThis.confirm = savedConfirm; });
  let active = true, release, prompts = 0;
  globalThis.confirm = () => { prompts++; return false; };
  globalThis.fetch = () => new Promise(resolve => { release = () => resolve(Response.json({ code:'REVISION_CONFLICT' }, {status:409})); });
  const pending = saveDocumentRevision({path:'note.txt',content:'unsaved'}, 'a'.repeat(64), {canInteract:() => active});
  active = false; release();
  assert.deepEqual(await pending, {notSaved:true});
  assert.equal(prompts, 0);
});

test('a replaced editor cannot prompt after waiting for the latest disk revision', async t => {
  const savedFetch = globalThis.fetch, savedConfirm = globalThis.confirm;
  t.after(() => { globalThis.fetch = savedFetch; globalThis.confirm = savedConfirm; });
  let active = true, release, prompts = 0;
  globalThis.confirm = () => { prompts++; return false; };
  globalThis.fetch = url => url.startsWith('/api/fileCodeContent')
    ? new Promise(resolve => { release = () => resolve(Response.json({revision:'b'.repeat(64)})); })
    : Promise.resolve(Response.json({code:'REVISION_CONFLICT'}, {status:409}));
  const pending = saveDocumentRevision({path:'note.txt',content:'unsaved'}, 'a'.repeat(64), {canInteract:() => active});
  while (!release) await new Promise(resolve => setTimeout(resolve, 0));
  active = false; release();
  assert.deepEqual(await pending, {notSaved:true});
  assert.equal(prompts, 1, 'only the initial copy choice was shown while the owner was active');
});
