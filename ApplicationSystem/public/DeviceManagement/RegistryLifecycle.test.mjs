// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryLifecycle.test.mjs
// This module verifies committed event ordering, listener isolation, reentrancy rules, and deterministic registry cleanup.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord, registerFixture } from './RegistryFixtures.mjs';

test('events follow commits, isolate subscribers, allow unsubscribe, and reject reentrant mutation', () => {
  const registry = createDeviceRegistry(); const seen = [];
  let handle;
  const unsubscribe = registry.reader.subscribe(event => {
    seen.push(event.type);
    if (event.device) {
      assert.equal(registry.reader.get(event.device.descriptor.identity.runtimeId) !== null, event.type !== 'device.deregistered');
      event.device.state.availability = 'mutated';
      assert.throws(() => handle.deregisterDevice(event.device.descriptor.identity.runtimeId), /during event/);
    }
  });
  registry.reader.subscribe(() => { throw new Error('listener failure'); });
  const received = [];
  registry.reader.subscribe(event => { if (event.device) received.push(event.device.state.availability); });
  handle = fixtureProvider(registry).handle;
  const bad = fixtureRecord(0); bad.state.channels[0].id = 'not-declared';
  assert.throws(() => handle.registerDevice('fixture-adapter', bad.descriptor, bad.state), /undeclared/);
  const id = registerFixture(handle, 0).runtimeId;
  assert.equal(received[0], 'available');
  handle.deregisterDevice(id); unsubscribe(); handle.deregister();
  assert.deepEqual(seen, ['provider.registered', 'device.registered', 'device.deregistered']);
  registry.admin.dispose(); registry.admin.dispose();
  assert.throws(() => registry.reader.list(), /disposed/);
});

test('adapter cleanup is idempotent and cannot mutate registry reentrantly', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  let calls = 0;
  handle.registerAdapter({ id: 'owned', name: 'owned', interfaceVersion: '1.0' }, () => {
    calls++;
    assert.throws(() => handle.registerAdapter({ id: 'illegal', name: 'illegal', interfaceVersion: '1.0' }), /during event/);
  });
  const record = fixtureRecord(0); handle.registerDevice('owned', record.descriptor, record.state);
  assert.equal(handle.deregisterAdapter('owned'), true);
  assert.equal(handle.deregisterAdapter('owned'), false);
  assert.equal(registry.reader.list().length, 0); assert.equal(calls, 1);
  handle.deregister(); handle.deregister();
});
