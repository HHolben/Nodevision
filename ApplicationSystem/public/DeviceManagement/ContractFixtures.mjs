// Nodevision/ApplicationSystem/public/DeviceManagement/ContractFixtures.mjs
// This module provides hardware-free scenarios for runtime state, software definitions, instances, and permission records.

import { deviceFixtures } from './Fixtures.mjs';

export function stateFixture(index, overrides = {}) {
  const device = deviceFixtures()[index];
  return { schemaVersion: '1.0', runtimeId: device.identity.runtimeId, providerId: device.identity.providerId,
    revision: 1, observedAt: 1000, availability: 'available', connection: 'disconnected',
    operation: 'inactive', authorization: 'unknown', capabilities: [],
    channels: device.channels.map(channel => ({ id: channel.id, availability: 'available' })), ...overrides };
}

export function definitionFixture(index = 8) {
  const device = deviceFixtures()[index];
  return { schemaVersion: '1.0', definitionId: `definition-${index}`, typeId: 'fixture.device', providerId: 'fixture.provider',
    name: device.name, origin: device.origin, classifications: device.classifications, capabilities: device.capabilities,
    channels: device.channels, configurationConstraints: [{ key: 'sensitivity', type: 'number', min: 0, max: 1 }],
    configuration: { sensitivity: 0.5 }, initialState: { [device.channels[0].id]: 0 } };
}

export function instanceFixture(runtimeId) {
  return { schemaVersion: '1.0', definitionId: 'definition-8', definitionProviderId: 'fixture.provider', runtimeId, providerId: 'fixture.provider' };
}

export function requestFixture() {
  return { schemaVersion: '1.0', requestId: 'request-1', requestedAt: 1000,
    consumer: { kind: 'editor', id: 'wav-editor', label: 'WAV editor' },
    scope: { principalId: 'principal-1', sessionId: 'session-1', runtimeId: 'fixture-microphone', providerId: 'fixture.provider',
      channel: { kind: 'channel', ids: ['audio'] }, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' },
    duration: { kind: 'session', expiresAt: 5000 } };
}

export function decisionFixture(request = requestFixture()) {
  return { schemaVersion: '1.0', requestId: request.requestId, scope: request.scope, duration: request.duration,
    decision: 'expired', platformPermission: 'unknown', decidedAt: 2000, provenance: { source: 'user', recordedAt: 2000 } };
}
