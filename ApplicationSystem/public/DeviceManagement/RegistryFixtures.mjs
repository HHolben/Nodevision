// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryFixtures.mjs
// This module supplies deterministic hardware-free providers and adapters for registry interoperability tests.

import { deviceFixtures } from './Fixtures.mjs';
import { stateFixture } from './ContractFixtures.mjs';

export function fixtureProvider(registry, id = 'fixture.provider', externalId = id) {
  const implementation = () => 'trusted implementation';
  const handle = registry.admin.registerProvider({ id, externalId, name: 'Fixture provider', interfaceVersion: '1.0',
    origins: ['physical', 'virtual', 'simulated'], transports: [], implementationTypes: ['fixture.device'],
    operations: [], discovery: 'none' }, { 'fixture.device': implementation });
  handle.registerAdapter({ id: 'fixture-adapter', name: 'Fixture adapter', interfaceVersion: '1.0' });
  return { handle, implementation };
}

export function fixtureRecord(index, provider = 'fixture.provider') {
  const descriptor = deviceFixtures()[index];
  const state = stateFixture(index);
  descriptor.identity.providerId = provider;
  state.providerId = provider;
  return { descriptor, state };
}

export function registerFixture(handle, index, provider = 'fixture.provider') {
  const { descriptor, state } = fixtureRecord(index, provider);
  return handle.registerDevice('fixture-adapter', descriptor, state);
}
