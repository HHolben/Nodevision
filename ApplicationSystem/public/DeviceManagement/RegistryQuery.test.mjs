// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryQuery.test.mjs
// This module verifies shared capability and channel queries across physical, virtual, simulated, input, and output fixtures.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord, registerFixture } from './RegistryFixtures.mjs';

test('compatible device and channel queries do not distinguish devices solely by origin', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  for (const index of [0, 1, 3, 4, 5, 8, 9, 10]) registerFixture(handle, index);
  const physicalKnob = fixtureRecord(8); physicalKnob.descriptor.origin = 'physical';
  physicalKnob.descriptor.identity.runtimeId = physicalKnob.state.runtimeId = 'physical-knob';
  handle.registerDevice('fixture-adapter', physicalKnob.descriptor, physicalKnob.state);
  const physicalLamp = fixtureRecord(9); physicalLamp.descriptor.origin = 'physical';
  physicalLamp.descriptor.identity.runtimeId = physicalLamp.state.runtimeId = 'physical-lamp';
  handle.registerDevice('fixture-adapter', physicalLamp.descriptor, physicalLamp.state);
  const knobs = registry.reader.queryChannels({ direction: 'input', representation: 'scalar', capabilities: ['acquisition.scalar'] });
  assert.deepEqual(new Set(knobs.map(result => result.device.descriptor.origin)), new Set(['physical', 'virtual']));
  const lamps = registry.reader.queryChannels({ direction: 'output', representation: 'boolean', capabilities: ['transmission.discrete'] });
  assert.deepEqual(new Set(lamps.map(result => result.device.descriptor.origin)), new Set(['physical', 'virtual']));
  assert.equal(registry.reader.queryChannels({ direction: 'input', representation: 'sampled-signal', quantity: 'voltage', unit: 'V' }).length, 2);
  assert.equal(registry.reader.query({ origins: ['simulated'], capabilities: ['generation.sampled-signal'] }).length, 1);
  assert.equal(registry.reader.query({ classifications: ['device.audio.microphone'] }).length, 1);
  assert.equal(registry.reader.queryChannels({ direction: 'bidirectional' }).length, 1);
  assert.throws(() => registry.reader.query({ capabilites: ['bad'] }), /unknown field/);
});

test('support, observed availability and authorization are distinct filters', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const id = registerFixture(handle, 0).runtimeId;
  const state = registry.reader.get(id).state;
  assert.equal(registry.reader.query({ capabilities: ['acquisition.sampled-signal'], capabilitySupport: 'adapter' }).length, 1);
  assert.equal(registry.reader.query({ capabilities: ['acquisition.sampled-signal'], capabilitySupport: 'available' }).length, 0);
  handle.updateState(id, { ...state, revision: 2, observedAt: 1001, capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], authorization: 'denied' });
  const available = registry.reader.queryChannels({ capabilities: ['acquisition.sampled-signal'], capabilitySupport: 'available', optionalCapabilities: ['monitoring.status', 'acquisition.sampled-signal'] });
  assert.equal(available.length, 1);
  assert.deepEqual([...available[0].matchedOptionalCapabilities], ['acquisition.sampled-signal']);
  assert.equal(available[0].device.state.authorization, 'denied');
  assert.equal(registry.reader.query({ authorizationObservation: 'authorized' }).length, 0);
});

test('device queries apply channel filters and never contact browser hardware', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, get() { throw new Error('unexpected hardware API'); } });
  try {
    const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
    registerFixture(handle, 0); registerFixture(handle, 1);
    assert.equal(registry.reader.query({ direction: 'input', representation: 'sampled-signal' }).length, 1);
    assert.equal(registry.reader.query({ direction: 'output', representation: 'sampled-signal' }).length, 1);
    registry.reader.queryChannels({ direction: 'output' });
    registry.admin.dispose();
  } finally {
    if (prior) Object.defineProperty(globalThis, 'navigator', prior);
    else delete globalThis.navigator;
  }
});

test('physical and simulated oscilloscopes share acquisition queries without identity substitution', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const physical = registerFixture(handle, 3).runtimeId;
  const simulated = fixtureRecord(3);
  simulated.descriptor.origin = 'simulated';
  simulated.descriptor.identity.runtimeId = simulated.state.runtimeId = 'simulated-scope';
  const virtualId = handle.registerDevice('fixture-adapter', simulated.descriptor, simulated.state).runtimeId;
  const matches = registry.reader.queryChannels({ direction: 'input', representation: 'sampled-signal', quantity: 'voltage', capabilities: ['acquisition.sampled-signal'] });
  assert.equal(matches.length, 4);
  assert.deepEqual(new Set(matches.map(item => item.device.descriptor.origin)), new Set(['physical', 'simulated']));
  assert.notEqual(physical, virtualId);
});
