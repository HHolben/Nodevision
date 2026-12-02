// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryState.test.mjs
// This module tests registry state consistency, atomic descriptor replacement, snapshots, and composite relationships.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord, registerFixture } from './RegistryFixtures.mjs';
import { definitionFixture } from './ContractFixtures.mjs';

const copy = value => JSON.parse(JSON.stringify(value));

test('state updates and descriptor replacements reject stale or undeclared records atomically', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const id = registerFixture(handle, 3).runtimeId;
  const snapshot = registry.reader.get(id);
  const state = copy(snapshot.state); state.revision = 2; state.observedAt++;
  state.channels.push({ id: 'ghost', availability: 'available' });
  assert.throws(() => handle.updateState(id, state), /undeclared channel/);
  state.channels.pop(); state.capabilities = [{ id: 'command.execute', status: 'available' }];
  assert.throws(() => handle.updateState(id, state), /undeclared capability/);
  state.capabilities = []; state.providerId = 'wrong'; assert.throws(() => handle.updateState(id, state), /identity/);
  state.providerId = 'fixture.provider'; state.runtimeId = 'wrong'; assert.throws(() => handle.updateState(id, state), /identity/);
  state.runtimeId = id; handle.updateState(id, state);
  assert.throws(() => handle.updateState(id, state), /stale/);
  const desc = copy(registry.reader.get(id).descriptor); desc.channels.pop();
  assert.throws(() => handle.replaceDescriptor(id, desc, 2), /undeclared channel/);
  const next = copy(state); next.revision = 3; next.observedAt++; next.channels.pop();
  handle.replaceDescriptor(id, desc, 2, next);
  assert.equal(registry.reader.get(id).descriptor.channels.length, 1);
  assert.throws(() => handle.replaceDescriptor(id, desc, 2), /stale/);
  handle.deregisterDevice(id); assert.throws(() => handle.updateState(id, next), /not found/);
});

test('snapshots are detached and omit sensitive identifiers', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const { descriptor, state } = fixtureRecord(0);
  descriptor.serialNumber = 'secret'; descriptor.metadata = { private: 'secret' }; descriptor.identity.persistentId = 'secret';
  const id = handle.registerDevice('fixture-adapter', descriptor, state).runtimeId;
  const value = registry.reader.get(id);
  assert.equal(value.descriptor.serialNumber, undefined); assert.equal(value.descriptor.metadata, undefined);
  assert.equal(value.descriptor.identity.persistentId, undefined);
  value.descriptor.channels[0].name = 'mutated'; value.state.availability = 'unavailable';
  assert.equal(registry.reader.get(id).state.availability, 'available');
  assert.notEqual(registry.reader.get(id).descriptor.channels[0].name, 'mutated');
});

test('composites report missing components and reject cycles', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const a = registerFixture(handle, 8).runtimeId, b = registerFixture(handle, 9).runtimeId;
  let descriptor = copy(registry.reader.get(a).descriptor);
  descriptor.composition = { components: [{ runtimeId: b }, { runtimeId: 'missing-device' }] };
  handle.replaceDescriptor(a, descriptor, 2);
  assert.equal(registry.reader.get(a).composition.status, 'incomplete');
  assert.ok(registry.reader.get(a).composition.unresolved.includes('missing-device'));
  const back = copy(registry.reader.get(b).descriptor); back.composition = { components: [{ runtimeId: a }] };
  assert.throws(() => handle.replaceDescriptor(b, back, 2), /circular/);
  descriptor.composition.components.pop(); handle.replaceDescriptor(a, descriptor, 3);
  assert.equal(registry.reader.get(a).composition.status, 'resolved');
  handle.deregisterDevice(b); assert.equal(registry.reader.get(a).composition.status, 'incomplete');
});

test('definition references may be incomplete but indirect cycles fail before insertion', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const a = definitionFixture(); a.components = [{ slot: 'child', kind: 'definition', ref: 'definition-b' }];
  handle.registerDefinition(a);
  const original = fixtureRecord(8); const id = handle.registerDevice('fixture-adapter', original.descriptor, original.state, a.definitionId).runtimeId;
  assert.equal(registry.reader.get(id).composition.status, 'incomplete');
  const b = definitionFixture(); b.definitionId = 'definition-b'; b.components = [{ slot: 'back', kind: 'definition', ref: a.definitionId }];
  assert.throws(() => handle.registerDefinition(b), /circular/);
  b.components = []; handle.registerDefinition(b);
  assert.equal(registry.reader.get(id).composition.status, 'resolved');
});


test('an owned definition remains incomplete without an instantiated owned component', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const child = definitionFixture(); child.definitionId = 'child-definition'; handle.registerDefinition(child);
  const parent = definitionFixture(); parent.components = [{ slot: 'child', kind: 'owned-definition', ref: child.definitionId }];
  handle.registerDefinition(parent);
  const fixture = fixtureRecord(8);
  const id = handle.registerDevice('fixture-adapter', fixture.descriptor, fixture.state, parent.definitionId).runtimeId;
  assert.equal(registry.reader.get(id).composition.status, 'incomplete');
  assert.ok(registry.reader.get(id).composition.unresolved.some(value => value.startsWith('owned-instance:')));
});

test('executable descriptors, unsupported state, and accessor input do not commit', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const fixture = fixtureRecord(0);
  fixture.descriptor.metadata = { callback() {} };
  assert.throws(() => handle.registerDevice('fixture-adapter', fixture.descriptor, fixture.state), /JSON data/);
  const next = fixtureRecord(0); next.state.operation = 'disposed';
  assert.throws(() => handle.registerDevice('fixture-adapter', next.descriptor, next.state), /disposed/);
  const third = fixtureRecord(0); let invoked = false;
  Object.defineProperty(third.descriptor, 'model', { enumerable: true, get() { invoked = true; return 'x'; } });
  assert.throws(() => handle.registerDevice('fixture-adapter', third.descriptor, third.state), /accessors/);
  assert.equal(invoked, false); assert.equal(registry.reader.list().length, 0);
});
