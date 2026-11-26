// Nodevision/ApplicationSystem/public/MetaWorld/Geographic/WorldFrame.test.mjs
// Exercise known UTM coordinates, orientation, units and fail-closed metadata validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldFrame } from './WorldFrame.mjs';

const metadata = {projectedCrs: 'EPSG:32617', origin: [500000, 0, 100], horizontalUnits: 'm', verticalUnits: 'ft', verticalDatum: 'unknown'};
test('translates the UTM central meridian into the existing east-up-south world axes', () => {
  const frame = createWorldFrame(metadata);
  const point = frame.geographicToLocal([-81, 0, 110]);
  assert.ok(Math.abs(point[0]) < 1e-6 && Math.abs(point[2]) < 1e-6);
  assert.ok(Math.abs(point[1] - 3.048) < 1e-9);
  assert.deepEqual(frame.projectedToLocal([500010, 20, 100]), [10, 0, -20]);
  const original = [-82, 36, 112];
  const roundtrip = frame.localToGeographic(frame.geographicToLocal(original));
  assert.ok(roundtrip.every((value, i) => Math.abs(value - original[i]) < 1e-8));
});
test('requires identified supported CRS and honest datum', () => {
  for (const change of [{projectedCrs: 'EPSG:26917'}, {projectedCrs: 'EPSG:32600'}, {verticalUnits: 'unknown'}, {verticalDatum: ''}, {origin: [NaN, 0, 0]}]) assert.throws(() => createWorldFrame({...metadata, ...change}));
  assert.throws(() => createWorldFrame(metadata).geographicToLocal([-100, 36, 0]), /outside/);
});


test('rejects arithmetic overflow rather than returning nonfinite coordinates', () => {
  const frame = createWorldFrame({...metadata, origin: [Number.MAX_VALUE, 0, 0]});
  assert.throws(() => frame.localToProjected([Number.MAX_VALUE, 0, 0]), /finite/);
});


test('converts explicitly declared NAD83 coordinates within NAD83 UTM without a WGS84 datum conversion', () => {
  const nad83 = {...metadata, projectedCrs: 'EPSG:26917', geographicCrs: 'EPSG:4269', verticalUnits: 'm', origin: [500000, 0, 0]};
  const frame = createWorldFrame(nad83);
  assert.equal(frame.geographicCrs, 'EPSG:4269');
  assert.equal(frame.projectedCrs, 'EPSG:26917');
  assert.equal(frame.verticalDatum, 'unknown');
  assert.equal(frame.horizontalUnits, 'm');
  assert.deepEqual(frame.origin, [500000, 0, 0]);
  const point = [-81, 36, 120];
  const local = frame.geographicToLocal(point);
  assert.ok(Math.abs(local[0]) < 1e-6);
  assert.ok(Math.abs(local[2] + 3983948.4532) < .001);
  const roundtrip = frame.localToGeographic(local);
  assert.ok(roundtrip.every((value, i) => Math.abs(value - point[i]) < 1e-8));
  assert.throws(() => createWorldFrame({...nad83, geographicCrs: 'EPSG:4326'}), /datum/);
  assert.throws(() => createWorldFrame({...nad83, geographicCrs: undefined}), /datum/);
  assert.throws(() => createWorldFrame({...nad83, projectedCrs: 'EPSG:26924'}), /Unsupported/);
});
