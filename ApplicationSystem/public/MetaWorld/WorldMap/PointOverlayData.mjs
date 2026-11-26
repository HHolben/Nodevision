// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/PointOverlayData.mjs
// This module transforms an explicitly declared LAS source sample into bounded terrain-local horizontal map points without inferring CRS or vertical alignment.

export const MAX_MAP_POINTS = 10000;

export function mapPointSample(points, frame, declaredCrs) {
  if (!frame || typeof frame.projectedToWorld !== 'function') throw Error('The selected terrain has no geographic coordinate frame.');
  if (!['EPSG:26917', 'EPSG:32634'].includes(declaredCrs) || declaredCrs !== frame.projectedCrs) throw Error('Declare the LAS projected CRS exactly matching the selected terrain.');
  if (!Number.isSafeInteger(points?.count) || points.count < 1 || points.count > 100000 || points.coordinates?.length !== points.count * 3) throw Error('Invalid bounded LAS sample.');
  const count = Math.min(points.count, MAX_MAP_POINTS), positions = new Float64Array(count * 2);
  for (let i = 0; i < count; i++) {
    const index = count === 1 ? 0 : Math.floor(i * (points.count - 1) / (count - 1));
    const easting = points.coordinates[index * 3], northing = points.coordinates[index * 3 + 1];
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) throw Error('LAS source coordinates are invalid.');
    const local = frame.projectedToWorld([easting, northing, 0]);
    if (!Number.isFinite(local[0]) || !Number.isFinite(local[2])) throw Error('LAS coordinates exceed the terrain frame.');
    positions[i * 2] = local[0];
    positions[i * 2 + 1] = local[2];
  }
  return {count, positions};
}
