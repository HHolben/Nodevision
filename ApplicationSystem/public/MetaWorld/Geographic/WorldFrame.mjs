// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/WorldFrame.mjs
// This module converts explicitly identified WGS84 or NAD83 UTM coordinates to a local east-up-south meter frame without converting between horizontal datums.

import proj4 from '../../vendor/geographic/projection.mjs';

export function createWorldFrame(metadata) {
  const code = metadata?.projectedCrs;
  const match = /^EPSG:(326|327|269)(0[1-9]|[1-5][0-9]|60)$/.exec(code ?? '');
  if (!match || (match[1] === '269' && Number(match[2]) > 23) || metadata.horizontalUnits !== 'm' || !['m', 'ft'].includes(metadata.verticalUnits)) throw Error('Unsupported frame CRS or units.');
  const nad83 = match[1] === '269';
  const geographicCrs = nad83 ? 'EPSG:4269' : 'EPSG:4326';
  if ((nad83 && metadata.geographicCrs !== geographicCrs) || (metadata.geographicCrs && metadata.geographicCrs !== geographicCrs)) throw Error('Geographic CRS must match the projected datum.');
  if (!Array.isArray(metadata.origin) || metadata.origin.length !== 3 || !metadata.origin.every(Number.isFinite)) throw Error('Frame origin must contain projected east, north and elevation.');
  if (typeof metadata.verticalDatum !== 'string' || !metadata.verticalDatum.trim()) throw Error('Provide a vertical datum or explicitly use unknown.');
  const zone = Number(match[2]), south = match[1] === '327';
  const datum = nad83 ? 'NAD83' : 'WGS84';
  const projection = proj4(geographicCrs, `+proj=utm +zone=${zone} ${south ? '+south ' : ''}+datum=${datum} +units=m +no_defs`);
  const factor = metadata.verticalUnits === 'ft' ? 0.3048 : 1;
  const origin = [...metadata.origin];
  function point(values) {
    if (!Array.isArray(values) || values.length !== 3 || !values.every(Number.isFinite)) throw Error('Expected three finite coordinates.');
    return values;
  }
  function projectedToLocal(values) {
    const [east, north, height] = point(values);
    return point([east - origin[0], (height - origin[2]) * factor, origin[1] - north]);
  }
  function localToProjected(values) {
    const [x, y, z] = point(values);
    return point([x + origin[0], origin[1] - z, y / factor + origin[2]]);
  }
  function geographicToLocal(values) {
    const [lon, lat, height] = point(values), west = zone * 6 - 186;
    if (lon < west || lon > west + 6 || lat < (south ? -80 : 0) || lat > (south ? 0 : 84)) throw Error('Coordinate is outside the declared UTM zone.');
    const [east, north] = projection.forward([lon, lat]);
    return projectedToLocal([east, north, height]);
  }
  function localToGeographic(values) {
    const [east, north, height] = localToProjected(values);
    const [lon, lat] = projection.inverse([east, north]);
    return point([lon, lat, height]);
  }
  return {projectedCrs: code, geographicCrs, horizontalUnits: 'm', verticalUnits: metadata.verticalUnits,
    verticalDatum: metadata.verticalDatum, origin: [...origin], projectedToLocal, localToProjected, geographicToLocal, localToGeographic};
}
