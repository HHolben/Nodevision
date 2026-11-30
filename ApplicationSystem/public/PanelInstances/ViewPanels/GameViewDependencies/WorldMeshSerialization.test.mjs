// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldMeshSerialization.test.mjs
// These tests exercise the production world mesh serializer across primitive, linked-resource and specialized equation shapes after its decomposition into focused modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '/lib/three/three.module.js';
import { serializeMesh } from './worldSave.mjs';

// Geometry and scale are reflected in the saved primitive's dimensions.
test('serializes primitive geometry and metadata', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), new THREE.MeshBasicMaterial({ color: 0x123456 }));
  mesh.position.set(1, 2, 3);
  mesh.scale.set(2, 1, 0.5);
  mesh.userData = { nvType: 'box', metaWorldLayerId: 'box-one', isSolid: false };
  const result = serializeMesh(mesh);
  assert.equal(result.id, 'box-one');
  assert.deepEqual(result.position, [1, 2, 3]);
  assert.deepEqual(result.size, [4, 3, 2]);
  assert.equal(result.color, '#123456');
});

// Media references and equation data remain part of their authored definitions.
test('serializes image references and specialized equation geometry', () => {
  const image = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.1), new THREE.MeshBasicMaterial());
  image.userData = { nvType: 'image-plane', imageFilePath: 'Images/example.png' };
  const savedImage = serializeMesh(image);
  assert.equal(savedImage.imageFile, 'Images/example.png');
  assert.deepEqual(savedImage.size, [2, 1]);
  const equation = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  equation.userData = { nvType: 'equation-collider-plane', equationCollider: { a: 1, b: 2, c: 3, d: 4 } };
  const savedEquation = serializeMesh(equation);
  assert.equal(savedEquation.type, 'equation-collider-plane');
  assert.equal(savedEquation.equationCollider.a, 1);
  assert.equal(savedEquation.equationCollider.d, 4);
});
