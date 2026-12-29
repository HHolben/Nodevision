import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '/lib/three/three.module.js';
import { captureAnimationBaseline, originalSceneSignature } from './GLBSceneSignature.mjs';

test('playback does not alter the original signature or lose the current pose', () => {
  const root = new THREE.Group();
  const animated = new THREE.Object3D();
  animated.name = 'Moving';
  root.add(animated);
  const clip = new THREE.AnimationClip('move', 1, [new THREE.VectorKeyframeTrack('Moving.position', [0, 1], [0, 0, 0, 0, 2, 0])]);
  const baseline = captureAnimationBaseline(root, [clip]);
  const signature = () => originalSceneSignature(root, baseline, child => child.userData.editorOwned);
  const original = signature();
  const inserted = new THREE.Object3D();
  inserted.userData.editorOwned = true;
  root.add(inserted);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  mixer.update(0.5);
  root.updateMatrixWorld(true);
  const before = animated.position.clone();
  const matrix = animated.matrix.clone();
  assert.equal(before.y, 1);
  assert.equal(signature(), original);
  assert.deepEqual(animated.position.toArray(), before.toArray());
  assert.deepEqual(animated.matrix.elements, matrix.elements);
  assert.equal(root.children.includes(inserted), true);
  animated.visible = false;
  assert.notEqual(signature(), original);
});

test('scene state is restored even if serialization throws', () => {
  const root = new THREE.Group();
  const animated = new THREE.Object3D();
  animated.name = 'Moving';
  const inserted = new THREE.Object3D();
  inserted.userData.editorOwned = true;
  root.add(animated, inserted);
  const clip = new THREE.AnimationClip('move', 1, [new THREE.VectorKeyframeTrack('Moving.position', [0, 1], [0, 0, 0, 0, 2, 0])]);
  const baseline = captureAnimationBaseline(root, [clip]);
  animated.position.y = 3;
  animated.updateMatrix();
  const matrix = animated.matrix.clone();
  root.toJSON = () => { throw Error('serialization failed'); };
  assert.throws(() => originalSceneSignature(root, baseline, child => child.userData.editorOwned), /serialization failed/);
  assert.equal(animated.position.y, 3);
  assert.deepEqual(animated.matrix.elements, matrix.elements);
  assert.deepEqual(root.children, [animated, inserted]);
});

test('unsupported animation bindings are rejected', () => {
  const root = new THREE.Group();
  const clip = new THREE.AnimationClip('unknown', 1, [new THREE.NumberKeyframeTrack('.material.opacity', [0, 1], [1, 0])]);
  assert.throws(() => captureAnimationBaseline(root, [clip]), /cannot be safely checked/);
});
