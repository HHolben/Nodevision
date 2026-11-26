// Nodevision/ApplicationSystem/public/PointCloud/PointSelectionState.test.mjs
// This test checks non-destructive classification, region selection and reversible sampled-voxel reduction state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPointSelection } from './PointSelectionState.mjs';

const fixture = () => ({count:5,coordinates:Float64Array.from([0,0,0,.1,.1,0,1,0,0,1,1,0,9,9,9]),classification:Uint8Array.from([2,2,2,2,3]),sourceIndices:Float64Array.from([5,7,11,13,99])});

test('filters and reduces a region without changing the original sample', () => {
  const original = fixture(), before = original.coordinates.slice(), replacements = [];
  const selection = createPointSelection(original, (...values) => replacements.push(values));
  assert.equal(selection.classification('2'), 4);
  assert.equal(selection.region([-1,-1,-1,2,2,1]).count, 4);
  assert.equal(selection.downsample(.5), 3);
  assert.deepEqual(Array.from(selection.getPoints().sourceIndices), [5,11,13]);
  assert.equal(selection.clearRegion(), 4);
  assert.equal(selection.getFilter(), '2');
  assert.equal(selection.classification(''), 5);
  assert.deepEqual(original.coordinates, before);
  assert.equal(replacements.length, 5);
});

test('rejects downsampling without a region or with an invalid voxel size', () => {
  const selection = createPointSelection(fixture(), () => {});
  assert.throws(() => selection.downsample(1), /region first/);
  selection.region([-1,-1,-1,2,2,1]);
  assert.throws(() => selection.downsample(0), /positive/);
  assert.equal(selection.getPoints().count, 4);
});
