// Nodevision/ApplicationSystem/Instrumentation/TypedSignalContract.test.mjs
// Exercise typed value and sampled routes and reject implicit unit or rate conversions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { negotiateTypedSignalRoute } from './TypedSignalContract.mjs';

test('typed connections require compatible directions, representations, units and bounds', () => {
  const source = { device: 'knob', channel: 'value', direction: 'output', representation: 'number', unit: '%', min: 0, max: 100 };
  const dest = { device: 'generator', channel: 'amplitude', direction: 'input', representation: 'number', unit: 'V', min: 0, max: 10 };
  assert.throws(() => negotiateTypedSignalRoute(source, dest), /explicit conversion/);
  const route = negotiateTypedSignalRoute(source, dest, { from: '%', to: 'V', scale: .1, offset: 0 });
  assert.equal(route.convert(50), 5); assert.throws(() => route.convert(101), /bounds/);
  source.max = 200; dest.max = 20; assert.throws(() => route.convert(101), /bounds/); source.max = 100; dest.max = 10;
  assert.throws(() => negotiateTypedSignalRoute(source, dest, { from: '%', to: 'V', scale: 1, offset: 0 }), /bounds/);
  assert.throws(() => negotiateTypedSignalRoute(source, { ...dest, direction: 'output' }), /endpoints/);
  const sampled = { ...source, representation: 'sampled-signal', unit: 'V', min: -1, max: 1, sampleRate: 48000 };
  assert.throws(() => negotiateTypedSignalRoute(sampled, { ...sampled, direction: 'input', sampleRate: 44100 }), /resampling/);
  assert.equal(negotiateTypedSignalRoute(sampled, { ...sampled, direction: 'input' }).convert(-.5), -.5);
});
