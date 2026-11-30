// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/publishedMidiIntegrity.test.mjs
// This module verifies exact runtime identity, restoration and failure handling with isolated in-memory Notebook services.
import assert from 'node:assert/strict';
import { scoreRuntimeDigest, scoreRuntimeReferences, verifyScoreRuntimes } from './publishedMidiIntegrity.mjs';

const old = 'old runtime', current = 'new runtime';
const oldPath = `NodevisionDependencies/score-${await scoreRuntimeDigest(old)}.mjs`;
const newPath = `NodevisionDependencies/score-${await scoreRuntimeDigest(current)}.mjs`;
const files = new Map([[oldPath, old], ['NodevisionDependencies/unrelated.mjs', 'keep']]);
let writes = 0, builds = 0;
const services = {
  read: async path => files.get(path) ?? null,
  current: async () => { builds++; return current; },
  write: async (path, text) => { writes++; files.set(path, text); },
};
const record = reference => ({ dataset: { script: `/* nodevision-published-midi */ import(${JSON.stringify(reference)});` } });
const oldRef = `../../${oldPath}`;
assert.deepEqual(scoreRuntimeReferences([record(oldRef), record(oldRef)], 'Folder With Space/Nested/page.html'), [oldPath]);
await verifyScoreRuntimes([oldPath, oldPath], services);
assert.equal(builds, 0); assert.equal(writes, 0);
await verifyScoreRuntimes([newPath], services);
assert.equal(files.get(newPath), current); assert.equal(writes, 1);
await verifyScoreRuntimes([newPath, oldPath], services);
assert.equal(writes, 1);
files.set(newPath, 'damaged');
await verifyScoreRuntimes([newPath], services);
assert.equal(files.get(newPath), current); assert.equal(writes, 2);
files.delete(oldPath);
await assert.rejects(verifyScoreRuntimes([oldPath], services), /cannot be restored/);
assert.equal(files.has(oldPath), false);
assert.equal(files.get('NodevisionDependencies/unrelated.mjs'), 'keep');
await assert.rejects(verifyScoreRuntimes([newPath], { ...services, read: async () => null, write: async () => {} }), /did not complete/);
await assert.rejects(verifyScoreRuntimes(['NodevisionDependencies/score-incorrect.mjs'], services), /identity/);
assert.throws(() => scoreRuntimeReferences([record('https://example.org/runtime.mjs')], 'page.html'), /reference/);
assert.throws(() => scoreRuntimeReferences([{ dataset: { script: '/* nodevision-published-midi */ arbitrary()' } }], 'page.html'), /identify/);
