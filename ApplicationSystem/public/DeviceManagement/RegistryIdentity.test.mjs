// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryIdentity.test.mjs
// This module verifies provider-scoped identity, legacy channel mapping, atomic registration, and device identity reuse.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord, registerFixture } from './RegistryFixtures.mjs';

test('identical names and provider local identifiers remain distinct and provider scoped', () => {
  const registry = createDeviceRegistry();
  const one = fixtureProvider(registry).handle;
  const two = fixtureProvider(registry, 'other.provider').handle;
  const a = fixtureRecord(0), b = fixtureRecord(0, 'other.provider');
  a.descriptor.identity.providerDeviceId = b.descriptor.identity.providerDeviceId = 'same external id';
  a.descriptor.identity.persistentId = b.descriptor.identity.persistentId = 'ambiguous';
  const first = one.registerDevice('fixture-adapter', a.descriptor, a.state);
  const second = two.registerDevice('fixture-adapter', b.descriptor, b.state);
  assert.notEqual(first.runtimeId, second.runtimeId);
  assert.equal(registry.reader.list().length, 2);
  assert.equal(one.lookupLocal('same external id').descriptor.identity.runtimeId, first.runtimeId);
  assert.throws(() => one.registerDevice('fixture-adapter', a.descriptor, a.state), /already registered/);
  const snap = registry.reader.get(first.runtimeId);
  assert.equal(snap.descriptor.identity.persistentId, undefined);
  assert.equal(snap.descriptor.identity.providerDeviceId, undefined);
});

test('legacy identifiers are mapped without loss or collisions, and invalid attempts roll back', () => {
  const registry = createDeviceRegistry();
  const handle = fixtureProvider(registry, 'provider.safe', 'legacy provider: 1').handle;
  const { descriptor, state } = fixtureRecord(3, 'legacy provider: 1');
  descriptor.identity.runtimeId = state.runtimeId = 'legacy/device 1';
  descriptor.channels[0].id = state.channels[0].id = 'unsafe/channel';
  descriptor.channels[1].id = state.channels[1].id = 'channel-1';
  const result = handle.registerDevice('fixture-adapter', descriptor, state);
  assert.equal(result.channels['unsafe/channel'], 'channel-2');
  assert.equal(result.channels['channel-1'], 'channel-1');
  assert.equal(handle.lookupLocal('legacy/device 1').descriptor.identity.runtimeId, result.runtimeId);
  const bad = fixtureRecord(0, 'legacy provider: 1'); bad.descriptor.identity.providerDeviceId = 'bad\u0000id';
  assert.throws(() => handle.registerDevice('fixture-adapter', bad.descriptor, bad.state), /control characters/);
  assert.equal(registry.reader.list().length, 1);
  handle.deregisterDevice(result.runtimeId);
  const reused = handle.registerDevice('fixture-adapter', descriptor, state);
  assert.notEqual(result.runtimeId, reused.runtimeId);
  assert.equal(registry.reader.get(result.runtimeId), null);
  assert.throws(() => handle.updateState(result.runtimeId, state), /not found/);
});

test('disconnected device keeps its runtime identity until deregistration', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const id = registerFixture(handle, 0).runtimeId;
  const state = registry.reader.get(id).state;
  handle.updateState(id, { ...state, revision: 2, observedAt: 1001, connection: 'connected' });
  handle.updateState(id, { ...state, revision: 3, observedAt: 1002, connection: 'disconnected' });
  assert.equal(registry.reader.get(id).descriptor.identity.runtimeId, id);
});

test('legacy mapping yields identifiers accepted by runtime and permission contracts', async () => {
  const { normalizePermissionRequest } = await import('./Permission.mjs');
  const { requestFixture } = await import('./ContractFixtures.mjs');
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry, 'safe.provider', 'legacy provider').handle;
  const { descriptor, state } = fixtureRecord(0, 'legacy provider');
  descriptor.channels[0].id = state.channels[0].id = 'legacy/audio channel';
  const result = handle.registerDevice('fixture-adapter', descriptor, state);
  const request = requestFixture();
  request.scope.providerId = 'safe.provider'; request.scope.runtimeId = result.runtimeId;
  request.scope.channel.ids = [result.channels['legacy/audio channel']];
  assert.equal(normalizePermissionRequest(request).scope.runtimeId, result.runtimeId);
});
