// Nodevision/ApplicationSystem/Instrumentation/VirtualControlDevices.test.mjs
// Verify independent controls, typed routing, explicit authorization, safe state and disposal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVirtualKnob, createVirtualLamp } from './VirtualControlDevices.mjs';
import { createTypedValueConnection } from './TypedValueConnection.mjs';

test('independent virtual controls enforce bounds and a typed route goes safe on authorization loss', () => {
  const a = createVirtualKnob({ id: 'a' }), b = createVirtualKnob({ id: 'b', initial: 25 }), lamp = createVirtualLamp({ id: 'lamp' });
  const sourceChannel = { device: 'a', channel: 'value', direction: 'output', representation: 'number', unit: '%', min: 0, max: 100 };
  const destinationChannel = { device: 'lamp', channel: 'brightness', direction: 'input', representation: 'number', unit: '%', min: 0, max: 100 };
  let allowed = false;
  assert.throws(() => createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => allowed }), /authorization/);
  allowed = true; const route = createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => allowed });
  a.set(48); assert.equal(lamp.value, 48); assert.equal(b.value, 25); assert.throws(() => a.set(48.5));
  allowed = false; a.set(49); assert.equal(lamp.value, 0); assert.equal(route.connected, false);
  assert.throws(() => createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel: { ...destinationChannel, unit: 'V' }, owner: {}, authorized: () => true }), /conversion/);
  const next = createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => true });
  a.dispose(); assert.equal(next.connected, false); assert.equal(lamp.value, 0); b.dispose(); lamp.dispose();
});
