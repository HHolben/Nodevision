// Nodevision/ApplicationSystem/Instrumentation/client/SimulatedInstrumentSource.mjs
// This module registers one deterministic simulated input with the existing trusted device registry.

import { createSimulatedSampledSignalAdapter } from '../../public/DeviceManagement/SimulatedSampledSignalAdapter.mjs';

export function createSimulatedInstrumentSource(service) {
  const providerId = 'instrument.simulation', adapterId = 'sine-input';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated instruments', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated sine input', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'simulated-sine' };
  const descriptor = { schemaVersion: '1.0', identity, name: 'Simulated sine input', origin: 'simulated', classifications: ['device.measurement.signal-source'], capabilities: [],
    channels: [{ id: 'signal', direction: 'input', representation: { kind: 'sampled-signal' }, unit: 'normalized', capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: [{ id: 'signal', availability: 'available' }] };
  const registration = provider.registerDevice(adapterId, descriptor, state);
  return Object.freeze({ runtimeId: registration.runtimeId, channelId: registration.channels.signal,
    createAdapter: () => createSimulatedSampledSignalAdapter({ providerId, adapterId, batchSize: 512, signals: [{ shape: 'sine', amplitude: 0.3, frequency: 440, offset: 0 }] }),
    dispose: () => provider.deregister() });
}
