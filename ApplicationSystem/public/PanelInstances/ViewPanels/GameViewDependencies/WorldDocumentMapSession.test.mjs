// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDocumentMapSession.test.mjs
// This test verifies that the production Map authoring callback can advance a shared document session for edits and history operations.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installWorldMapAuthoring } from '../../../MetaWorld/WorldMap/Bridge.mjs';
import { createWorldDocumentSession, bindWorldDocumentSession, markWorldDocumentChanged } from './WorldDocumentSession.mjs';

test('Map edits and history use the associated world session', () => {
  const world = {};
  const session = createWorldDocumentSession('world.html');
  bindWorldDocumentSession(world, session);
  const empty = { version: 1, operations: [], biomes: [], wildlife: [] };
  const entry = { def: { id: 'terrain', worldMap: empty }, object3d: { position: { x: 0, z: 0 }, userData: { terrainRuntime: { setWorldMap() {} } } } };
  let history;
  const bridge = { recordSessionTransaction(value) { history = value; } };
  const previous = globalThis.window;
  globalThis.window = { VRWorldContext: { movementState: { playerMode: 'creative' }, objects: [] } };
  try {
    installWorldMapAuthoring(bridge, { layerEntries: [entry], changed() { markWorldDocumentChanged(world); } });
    bridge.updateWorldMap('terrain', { ...empty, operations: [{ id: 'hill', tool: 'raise', radius: 4, points: [[0, 0]], strength: 2, falloff: 0 }] });
    assert.equal(session.generation, 1);
    const save = session.beginSave();
    history.undo();
    assert.equal(session.generation, 2);
    assert.equal(session.finishSave(save, true), false);
    history.redo();
    assert.equal(session.generation, 3);
  } finally { globalThis.window = previous; }
});
