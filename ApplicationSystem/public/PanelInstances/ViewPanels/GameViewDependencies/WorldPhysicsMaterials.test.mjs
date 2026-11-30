// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldPhysicsMaterials.test.mjs
// These tests verify material resolution and collider metadata for solid and liquid world objects.

import test from 'node:test';
import assert from 'node:assert/strict';
import { isLiquidMaterialDefinition, ensureWorldObjectPhysicsMaterial, applyPhysicsMaterialToMesh, makeObjectColliderRef } from './WorldPhysicsMaterials.mjs';

test('solid objects receive a material and liquids do not receive solid colliders', () => {
  const solid = { isSolid: true, position: [0, 0, 0], size: [1, 1, 1] };
  const material = ensureWorldObjectPhysicsMaterial(solid);
  assert.ok(material);
  const mesh = { userData: {}, scale: { x: 1, y: 1, z: 1 } };
  applyPhysicsMaterialToMesh(mesh, material);
  assert.equal(mesh.userData.physicsMaterialId, material);
  class Vector3 { constructor(...values) { this.values = values; } }
  const collider = makeObjectColliderRef({ Vector3 }, mesh, solid, 'sphere');
  assert.equal(collider.materialId, material);
  assert.equal(collider.radius, 1);
  assert.equal(isLiquidMaterialDefinition({ material: 'water' }), true);
  assert.equal(makeObjectColliderRef({ Vector3 }, mesh, { ...solid, material: 'water' }, 'sphere'), null);
});
