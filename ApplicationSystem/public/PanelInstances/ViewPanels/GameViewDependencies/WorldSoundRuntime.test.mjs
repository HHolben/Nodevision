// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSoundRuntime.test.mjs
// These tests exercise the extracted sound-object runtime's geometry, authored settings and cleanup behavior without accessing real audio hardware or network resources.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '/lib/three/three.module.js';
import { createSoundObjectMesh, disposeSoundObjectRuntime, normalizeSoundObjectRange, normalizeSoundObjectVolume } from './WorldSoundRuntime.mjs';

// A sound object without a source still retains its editable visual and settings.
test('sound object geometry and bounded settings survive creation', () => {
  const mesh = createSoundObjectMesh(THREE, { size: [0.4], volume: 2, range: -1, color: '#ff0000' }, 'world.html');
  assert.equal(mesh.geometry.parameters.radius, 0.4);
  assert.equal(mesh.userData.soundObject.volume, 1);
  assert.equal(mesh.userData.soundObject.range, 0);
  assert.equal(normalizeSoundObjectVolume(NaN), 0.8);
  assert.equal(normalizeSoundObjectRange(NaN), 14);
  assert.doesNotThrow(() => disposeSoundObjectRuntime(mesh));
  mesh.geometry.dispose();
  mesh.material.dispose();
});
