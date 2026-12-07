// Nodevision/ApplicationSystem/public/RecentFilesManifestClient.test.mjs
// Verify legacy migration merges, recording is incremental, and clear remains an explicit replacement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRecentManifestEntries, saveRecentManifestEntries } from './RecentFilesManifestClient.mjs';

test('client distinguishes migration, record and clear requests', async () => {
  const originalFetch = globalThis.fetch, originalStorage = globalThis.localStorage, calls = [];
  globalThis.localStorage = { getItem:() => JSON.stringify([{ path:'legacy.txt', editedAt:1 }]) };
  globalThis.fetch = async (_url, options = {}) => {
    if (options.method === 'POST') calls.push(JSON.parse(options.body));
    return { ok:true, json:async () => ({ files:[] }) };
  };
  try {
    assert.deepEqual(await loadRecentManifestEntries(), [{ path:'legacy.txt', editedAt:1 }]);
    await saveRecentManifestEntries([{ path:'new.txt', editedAt:2 }], { path:'new.txt', editedAt:2 });
    await saveRecentManifestEntries([]);
    assert.deepEqual(calls, [
      { operation:'merge', files:[{ path:'legacy.txt', editedAt:1 }] },
      { operation:'record', entry:{ path:'new.txt', editedAt:2 } },
      { files:[] },
    ]);
  } finally { globalThis.fetch = originalFetch; globalThis.localStorage = originalStorage; }
});
