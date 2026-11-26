// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryProjectedRegistration.mjs
// This module maps an explicitly supplied north-up projected image extent into an existing matching terrain-local coordinate frame.

export function projectedImageControlPoints(frame, crs, bounds, width, height) {
  if (!frame || typeof frame.projectedToWorld !== 'function') throw Error('This terrain has no geographic coordinate frame.');
  if (crs !== frame.projectedCrs || !['EPSG:26917', 'EPSG:32634'].includes(crs)) throw Error('Image CRS must explicitly match the terrain projected CRS.');
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) || bounds[0] >= bounds[2] || bounds[1] >= bounds[3]) throw Error('Enter finite west, south, east and north projected bounds in metres.');
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('Load an image first.');
  const [west, south, east, north] = bounds;
  return [
    {source:[0,0], projected:[west,north]},
    {source:[width,0], projected:[east,north]},
    {source:[0,height], projected:[west,south]},
    {source:[width,height], projected:[east,south]}
  ].map(({source, projected}) => {
    const world = frame.projectedToWorld([...projected, 0]);
    if (!Array.isArray(world) || !world.every(Number.isFinite)) throw Error('Projected image extent exceeds numeric limits.');
    return {source, target:[world[0],world[2]]};
  });
}
