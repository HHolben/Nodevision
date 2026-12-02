// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryProviders.test.mjs
// This module verifies trusted provider, adapter, definition, and implementation lifecycle boundaries.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord, registerFixture } from './RegistryFixtures.mjs';
import { definitionFixture } from './ContractFixtures.mjs';

test('trusted provider resolution and independent definition instances', () => {
  const registry = createDeviceRegistry();
  const { handle, implementation } = fixtureProvider(registry);
  assert.equal(handle.resolveImplementation('fixture.device'), implementation);
  assert.throws(() => handle.resolveImplementation('evil.module'), /unknown/);
  assert.throws(() => fixtureProvider(registry), /already registered/);
  const definition = definitionFixture(); handle.registerDefinition(definition);
  const first = fixtureRecord(8); const second = fixtureRecord(8);
  second.descriptor.identity.runtimeId = second.state.runtimeId = 'second-knob';
  const a = handle.registerDevice('fixture-adapter', first.descriptor, first.state, definition.definitionId);
  const b = handle.registerDevice('fixture-adapter', second.descriptor, second.state, definition.definitionId);
  assert.notEqual(a.runtimeId, b.runtimeId);
  assert.equal(registry.reader.get(a.runtimeId).definition.definitionId, registry.reader.get(b.runtimeId).definition.definitionId);
  assert.equal(registry.reader.getProvider('fixture.provider').name, 'Fixture provider');
  assert.equal(registry.reader.getAdapter('fixture.provider', 'fixture-adapter').name, 'Fixture adapter');
  assert.equal(registry.reader.listAdapters('fixture.provider').length, 1);
  assert.equal('resolveImplementation' in registry.reader, false);
  definition.typeId = 'evil.module'; assert.throws(() => handle.registerDefinition(definition), /trusted/);
});

test('provider failures clean devices and adapters exactly once and stale handles cannot spoof', () => {
  const registry = createDeviceRegistry(); const events = [];
  registry.reader.subscribe(event => events.push(event.type));
  const handle = fixtureProvider(registry).handle;
  let disposed = 0;
  handle.registerAdapter({ id: 'cleanup', name: 'cleanup', interfaceVersion: '1.0' }, () => { disposed++; throw Error('cleanup failure'); });
  registerFixture(handle, 0);
  handle.fail();
  assert.equal(disposed, 1); assert.equal(registry.reader.list().length, 0);
  assert.deepEqual(events, ['provider.registered', 'device.registered', 'device.deregistered', 'provider.failed']);
  assert.throws(() => handle.registerDevice('fixture-adapter', ...Object.values(fixtureRecord(0))), /not registered/);
  const other = fixtureProvider(registry).handle;
  assert.throws(() => handle.deregisterDevice('device-1'), /not registered/);
  other.deregister(); registry.admin.dispose(); registry.admin.dispose();
});

test('untrusted implementation references cannot be used as executable implementations', () => {
  const registry = createDeviceRegistry();
  const input = { id: 'p', name: 'p', interfaceVersion: '1.0', origins: ['virtual'], transports: [], implementationTypes: ['fixture.device'], operations: [], discovery: 'none' };
  assert.throws(() => registry.admin.registerProvider(input, { 'fixture.device': './untrusted.js' }), /trusted implementation/);
  const handle = fixtureProvider(registry).handle;
  const data = fixtureRecord(0, 'impostor');
  assert.throws(() => handle.registerDevice('fixture-adapter', data.descriptor, data.state), /provider identity mismatch/);
  assert.equal(registry.reader.list().length, 0);
});
