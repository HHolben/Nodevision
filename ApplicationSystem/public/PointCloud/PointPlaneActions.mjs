// Nodevision/ApplicationSystem/public/PointCloud/PointPlaneActions.mjs
// This module owns a temporary sampled-plane overlay and explicit OBJ download resources for one point viewer.

import { fitPointPlane } from './PlaneFit.mjs';
import { planeObj, showPlaneSurface } from './PlaneSurface.mjs';

export function createPointPlaneActions(scene, THREE, getPoints, getOrigin, sourceName, draw) {
  let disposePlane = null;
  const downloads = new Map();
  const clearPlane = () => { disposePlane?.(); disposePlane = null; draw(); };
  return {
    clearPlane,
    fit() {
      const plane = fitPointPlane(getPoints());
      const next = showPlaneSurface(scene, THREE, plane, getOrigin());
      disposePlane?.(); disposePlane = next; draw();
      return plane;
    },
    download(plane) {
      const blob = new Blob([planeObj(plane, sourceName, getPoints().sourceIndices)], {type: 'text/plain'});
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'nodevision-fitted-plane.obj';
      try { anchor.click(); } catch (error) { URL.revokeObjectURL(url); throw error; }
      const timer = setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(url); }, 1000);
      downloads.set(url, timer);
    },
    dispose() {
      clearPlane();
      for (const [url, timer] of downloads) { clearTimeout(timer); URL.revokeObjectURL(url); }
      downloads.clear();
    },
  };
}
