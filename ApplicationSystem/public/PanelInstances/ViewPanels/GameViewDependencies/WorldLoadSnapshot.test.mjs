// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldLoadSnapshot.test.mjs
// These tests verify that in-memory Sandbox definitions receive a persistence snapshot only when their source matches the exact server response and that separately created definitions do not share ownership.
import test from 'node:test';
import assert from 'node:assert/strict';
import { associateWorldSnapshot, readMatchingWorldSnapshot, worldSnapshotFor } from './WorldLoadSnapshot.mjs';

// The association is private to the original in-memory definition.
test('live world snapshots require matching source and stay instance-owned', () => {
  const revision = 'a'.repeat(64), definition = { objects: [] }, other = { objects: [] };
  associateWorldSnapshot(definition, 'world.html', '<p>source</p>', { sourceHtml: '<p>other</p>', revision });
  assert.equal(worldSnapshotFor(definition), null);
  associateWorldSnapshot(definition, 'world.html', '<p>source</p>', { sourceHtml: '<p>source</p>', revision });
  assert.deepEqual(worldSnapshotFor(definition), { path: 'world.html', sourceHtml: '<p>source</p>', revision });
  assert.equal(worldSnapshotFor(other), null);
  assert.equal(worldSnapshotFor(structuredClone(definition)), null);
  assert.deepEqual(Object.keys(definition), ['objects']);
  associateWorldSnapshot(definition, 'world.html', '<p>changed</p>', { sourceHtml: '<p>source</p>', revision });
  assert.equal(worldSnapshotFor(definition), null);
});

// A newer authorized read is never associated with an older parsed definition.
test('only byte-identical authorized reads produce a world snapshot', async () => {
  const original = globalThis.fetch;
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 60, 112, 62, 120]);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
  try {
    globalThis.fetch = async () => new Response(bytes);
    const snapshot = await readMatchingWorldSnapshot('world.html', digest);
    assert.equal(snapshot.revision, digest);
    assert.equal(snapshot.sourceHtml, '\ufeff<p>x');
    assert.equal(await readMatchingWorldSnapshot('world.html', 'f'.repeat(64)), null);
    globalThis.fetch = async () => new Response('', { status: 403 });
    assert.equal(await readMatchingWorldSnapshot('world.html', digest), null);
  } finally { globalThis.fetch = original; }
});
