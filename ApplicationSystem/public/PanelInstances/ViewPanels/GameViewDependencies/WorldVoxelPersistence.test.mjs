// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldVoxelPersistence.test.mjs
// These tests verify that production world serialization and loading preserve voxel placement and metadata when compacting and expanding compatible objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactVoxelDefinitions } from './WorldVoxelCompaction.mjs';
import { expandVoxelPatternDefinitions } from './WorldVoxelExpansion.mjs';

// Adjacent compatible voxels may be compacted but must reopen at their original positions.
test('voxel patterns round-trip positions and material fields', () => {
  const source = [0, 1, 2].map(x => ({ type: 'box', isVoxel: true, voxel: true, position: [x, 0, 0], size: [1, 1, 1], color: '#aabbcc' }));
  const compacted = compactVoxelDefinitions(source);
  assert.equal(compacted.length, 1);
  assert.equal(compacted[0].type, 'voxel-pattern');
  const expanded = expandVoxelPatternDefinitions(compacted);
  assert.deepEqual(expanded.map(item => item.position), source.map(item => item.position));
  assert.ok(expanded.every(item => item.color === '#aabbcc' && item.isVoxel));
});
