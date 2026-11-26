// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/TerrainFrame.mjs
// This module exposes the persisted geographic terrain recipe as a local coordinate frame while preserving its scale, vertical exaggeration and unknown datum.

import { createWorldFrame } from './WorldFrame.mjs';

export function createTerrainFrame(geographic) {
  // Existing version-one and version-two recipes have a fixed WGS84 UTM 34N interpretation.
  const legacy = [1, 2].includes(geographic?.version) && geographic.projection === 'EPSG:32634';
  const nad83 = geographic?.version === 3 && geographic.projection === 'EPSG:26917' && geographic.geographicCrs === 'EPSG:4269';
  if ((!legacy && !nad83) ||
      !Array.isArray(geographic.origin) || geographic.origin.length !== 2 || !geographic.origin.every(Number.isFinite) ||
      !Number.isFinite(geographic.horizontalScale) || geographic.horizontalScale <= 0 ||
      !Number.isFinite(geographic.verticalExaggeration) || geographic.verticalExaggeration <= 0 ||
      !Number.isFinite(geographic.verticalOffset)) throw Error('Invalid geographic terrain frame.');
  const frame = createWorldFrame({projectedCrs: geographic.projection, geographicCrs: nad83 ? 'EPSG:4269' : 'EPSG:4326', origin: [...geographic.origin, 0], horizontalUnits: 'm', verticalUnits: 'm', verticalDatum: 'unknown'});
  const horizontal = geographic.horizontalScale;
  const vertical = geographic.verticalExaggeration;
  const offset = geographic.verticalOffset;
  const toWorld = ([x, y, z]) => {
    const result = [x * horizontal, y * vertical + offset, z * horizontal];
    if (!result.every(Number.isFinite)) throw Error('Terrain frame coordinates exceed numeric limits.');
    return result;
  };
  const fromWorld = ([x, y, z]) => [x / horizontal, (y - offset) / vertical, z / horizontal];
  return {
    projectedCrs: geographic.projection,
    geographicCrs: nad83 ? 'EPSG:4269' : 'EPSG:4326',
    horizontalDatum: nad83 ? 'NAD83' : 'WGS84',
    verticalDatum: 'unknown',
    sourceVerticalCrsCode: geographic.elevation?.verticalCrsCode ?? null,
    sourceVerticalUnits: geographic.elevation?.verticalUnits ?? 'unknown',
    projectedToWorld: point => toWorld(frame.projectedToLocal(point)),
    worldToProjected: point => frame.localToProjected(fromWorld(point)),
    geographicToWorld: point => toWorld(frame.geographicToLocal(point)),
    worldToGeographic: point => frame.localToGeographic(fromWorld(point))
  };
}
