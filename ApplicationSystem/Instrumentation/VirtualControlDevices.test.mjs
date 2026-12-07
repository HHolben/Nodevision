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
  assert.throws(() => createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: async () => false }), /authorization/);
  allowed = true; const route = createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => allowed });
  a.set(48); assert.equal(lamp.value, 48); assert.equal(b.value, 25); assert.throws(() => a.set(48.5));
  allowed = false; a.set(49); assert.equal(lamp.value, 0); assert.equal(route.connected, false);
  assert.throws(() => createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel: { ...destinationChannel, unit: 'V' }, owner: {}, authorized: () => true }), /conversion/);
  const next = createTypedValueConnection({ source: a, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => true });
  a.dispose(); assert.equal(next.connected, false); assert.equal(lamp.value, 0); b.dispose(); lamp.dispose();
});

test('destination disposal and authorization errors invalidate a route and leave the lamp safe', () => {
  const sourceChannel = { device: 'a', channel: 'value', direction: 'output', representation: 'number', unit: '%', min: 0, max: 100 };
  const destinationChannel = { device: 'lamp', channel: 'brightness', direction: 'input', representation: 'number', unit: '%', min: 0, max: 100 };
  const knob = createVirtualKnob({ id: 'a', initial: 50 }), lamp = createVirtualLamp({ id: 'lamp' }); let throws = false;
  const route = createTypedValueConnection({ source: knob, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => { if (throws) throw Error('authorization unavailable'); return true; } });
  throws = true; assert.throws(() => knob.set(51), /authorization unavailable/); assert.equal(route.connected, false); assert.equal(lamp.value, 0);
  const next = createTypedValueConnection({ source: knob, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => true });
  lamp.dispose(); assert.equal(next.connected, false); knob.dispose();
});

test('subscription cleanup faults do not prevent safe output or leave synchronous disposal subscribed', () => {
  const sourceChannel = { device: 'a', channel: 'value', direction: 'output', representation: 'number', unit: '%', min: 0, max: 100 };
  const destinationChannel = { device: 'lamp', channel: 'brightness', direction: 'input', representation: 'number', unit: '%', min: 0, max: 100 };
  let safe = 0, removed = 0;
  const destination = { available: true, write() {}, safe() { safe++; }, subscribe() { return () => { removed++; }; } };
  const broken = { available: true, value: 20, subscribe() { return () => { throw Error('unsubscribe failed'); }; } };
  const route = createTypedValueConnection({ source: broken, destination, sourceChannel, destinationChannel, owner: {}, authorized: () => true });
  assert.throws(() => route.disconnect(), /cleanup failed/); assert.equal(safe, 1); assert.equal(removed, 1); assert.equal(route.connected, false); assert.equal(route.cleanupStatus, 'unknown');
  assert.throws(() => createTypedValueConnection({ source: broken, destination, sourceChannel, destinationChannel, owner: {}, authorized: () => true }), /unconfirmed writer/);
  const otherDestination = { ...destination };
  const immediate = { available: true, value: 20, subscribe(fn) { fn({ type: 'disposed' }); return () => { removed++; }; } };
  assert.throws(() => createTypedValueConnection({ source: immediate, destination: otherDestination, sourceChannel, destinationChannel, owner: {}, authorized: () => true }), /ended during subscription/);
  assert.equal(safe, 2); assert.equal(removed, 3);
});

test('conflicting writers and chained or cyclic event routes are rejected until cleanup', () => {
  const a = createVirtualKnob({ id: 'a' }), b = createVirtualKnob({ id: 'b' }), lamp = createVirtualLamp({ id: 'lamp' });
  const channel = (device, direction) => ({ device, channel: 'value', direction, representation: 'number', unit: '%', min: 0, max: 100 });
  const connect = (source, destination, src, dst) => createTypedValueConnection({ source, destination, sourceChannel: channel(src, 'output'), destinationChannel: channel(dst, 'input'), owner: {}, authorized: () => true });
  const first = connect(a, lamp, 'a', 'lamp');
  assert.throws(() => connect(b, lamp, 'b', 'lamp'), /writer/);
  first.disconnect(); const second = connect(b, lamp, 'b', 'lamp'); b.set(20); assert.equal(lamp.value, 20);
  second.disconnect(); a.dispose(); b.dispose(); lamp.dispose();
  const node = () => ({ available: true, value: 0, subscribe() { return () => {}; }, write() {}, safe() {} });
  const x = node(), y = node(); const edge = connect(x, y, 'x', 'y');
  assert.throws(() => connect(y, x, 'y', 'x'), /chained or cyclic/i);
  edge.disconnect(); assert.throws(() => connect(x, x, 'x', 'x'), /chained or cyclic/i);
});

test('two simultaneous virtual routes remain independent through repeated creation and disposal', () => {
  const channel = (device, direction) => ({ device, channel: 'value', direction, representation: 'number', unit: '%', min: 0, max: 100 });
  for (let cycle = 0; cycle < 100; cycle++) {
    const knobs = [createVirtualKnob({ id: 'a' }), createVirtualKnob({ id: 'b' })], lamps = [createVirtualLamp({ id: 'x' }), createVirtualLamp({ id: 'y' })];
    let allowed = true;
    const routes = knobs.map((source, index) => createTypedValueConnection({ source, destination: lamps[index], sourceChannel: channel(source.id, 'output'), destinationChannel: channel(lamps[index].id, 'input'), owner: {}, authorized: () => index === 0 ? allowed : true }));
    knobs[0].set(20); knobs[1].set(70); assert.deepEqual(lamps.map(lamp => lamp.value), [20, 70]);
    allowed = false; knobs[0].set(21); assert.equal(routes[0].connected, false); assert.deepEqual(lamps.map(lamp => lamp.value), [0, 70]);
    knobs[0].dispose(); knobs[1].set(71); assert.equal(lamps[1].value, 71);
    routes[1].disconnect(); assert.equal(lamps[1].value, 0);
    knobs[1].dispose(); lamps.forEach(lamp => lamp.dispose());
  }
});

test('one faulty listener cannot prevent other routes from observing disposal', () => {
  const knob = createVirtualKnob({ id: 'a' }), lamp = createVirtualLamp({ id: 'lamp' });
  const sourceChannel = { device: 'a', channel: 'value', direction: 'output', representation: 'number', unit: '%', min: 0, max: 100 };
  const destinationChannel = { device: 'lamp', channel: 'brightness', direction: 'input', representation: 'number', unit: '%', min: 0, max: 100 };
  knob.subscribe(() => { throw Error('listener failed'); });
  const route = createTypedValueConnection({ source: knob, destination: lamp, sourceChannel, destinationChannel, owner: {}, authorized: () => true });
  assert.throws(() => knob.set(40), /listener failed/); assert.equal(lamp.value, 40);
  assert.throws(() => knob.dispose(), /listener failed/); assert.equal(route.connected, false); assert.equal(lamp.value, 0); assert.equal(knob.available, false);
  lamp.dispose();
});
