// Nodevision/ApplicationSystem/public/PointCloud/PointSelectionState.mjs
// This module coordinates non-destructive classification and source-coordinate region selection over one bounded point sample.

import { filterPointsByBounds, filterPointsByClassification } from './PointFilter.mjs';
import { downsamplePointVoxels } from './PointVoxelSample.mjs';

export function createPointSelection(original, replace) {
  let filter = '', selected = original, region = false;
  const filtered = value => value === '' ? original : filterPointsByClassification(original, Number(value));
  return {
    getPoints: () => selected,
    getFilter: () => filter || null,
    isRegion: () => region,
    classification(value) {
      const next = filtered(value);
      replace(next, value || null, false);
      filter = value; selected = next; region = false;
      return next.count;
    },
    region(bounds) {
      const next = filterPointsByBounds(filtered(filter), bounds);
      replace(next, filter || null, true);
      selected = next; region = true;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < next.count; i++) for (let axis = 0; axis < 3; axis++) {
        const value = next.coordinates[i * 3 + axis];
        min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
      }
      return {count: next.count, min, max};
    },
    downsample(size) {
      if (!region) throw Error('Select a sampled region first.');
      const next = downsamplePointVoxels(selected, size);
      replace(next, filter || null, true);
      selected = next;
      return next.count;
    },
    clearRegion() {
      const next = filtered(filter);
      replace(next, filter || null, false);
      selected = next; region = false;
      return next.count;
    },
  };
}
