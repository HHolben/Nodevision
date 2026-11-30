// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSaveObservation.test.mjs
// These tests verify that world save comparisons ignore generated timestamps but detect changes to persistent document content.

import test from 'node:test';
import assert from 'node:assert/strict';
import { worldSaveObservation } from './WorldSaveObservation.mjs';

test('save comparison ignores only the generated metadata timestamp', () => {
  const world = { metadata: { lastSavedAt: 'first', settings: { lighting: 1 } }, objects: [{ id: 'object', position: [0, 0, 0] }] };
  const original = worldSaveObservation(world);
  world.metadata.lastSavedAt = 'second';
  assert.equal(worldSaveObservation(world), original);
  world.metadata.settings.lighting = 2;
  assert.notEqual(worldSaveObservation(world), original);
  world.metadata.settings.lighting = 1;
  world.objects[0].position[0] = 4;
  assert.notEqual(worldSaveObservation(world), original);
});
