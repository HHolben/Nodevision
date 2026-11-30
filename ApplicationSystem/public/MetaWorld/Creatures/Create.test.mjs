// Nodevision/ApplicationSystem/public/MetaWorld/Creatures/Create.test.mjs
// These tests verify that new creature documents use a single conditional creation request and report destination conflicts without replacing existing content.

import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { newCreatureWorld, writeNewCreature } from './Create.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test('new creature creation requires an absent destination', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ success: true }) };
  };
  try {
    const world = newCreatureWorld({ name: 'Test Creature' });
    const result = await writeNewCreature('creature.html', world);
    assert.equal(result.path, 'creature.html');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/api/save');
    assert.equal(requests[0].body.expectedSha256, null);
    assert.match(requests[0].body.content, /nodevision-metaworld/);
  } finally { globalThis.fetch = originalFetch; }
});

test('a conflicting destination is reported without retrying an overwrite', async () => {
  const originalFetch = globalThis.fetch;
  let count = 0;
  globalThis.fetch = async () => { count += 1; return { ok: false, json: async () => ({ code: 'REVISION_CONFLICT' }) }; };
  try {
    await assert.rejects(writeNewCreature('creature.html', newCreatureWorld()), /destination already exists/);
    assert.equal(count, 1);
  } finally { globalThis.fetch = originalFetch; }
});
