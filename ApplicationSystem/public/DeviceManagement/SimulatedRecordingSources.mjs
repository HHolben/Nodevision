// Nodevision/ApplicationSystem/public/DeviceManagement/SimulatedRecordingSources.mjs
// This module describes the built-in hardware-free recording sources supported by the sampled-signal simulation adapters without enumerating physical devices.
export const simulatedRecordingSources = Object.freeze([
  Object.freeze({ id: 'generator', instanceId: 'simulation-generator', name: 'Virtual function generator', availability: 'available', channels: Object.freeze(['Signal output']) }),
  Object.freeze({ id: 'scope', instanceId: 'simulation-scope', name: 'Simulated oscilloscope', availability: 'available', channels: Object.freeze(['CH1', 'CH2']) }),
]);
export const simulatedRecordingCatalog = Object.freeze({ list: () => simulatedRecordingSources, subscribe: () => () => {} });
export function isBuiltInRecordingSource(id, instanceId) { return simulatedRecordingSources.some(source => source.id === id && source.instanceId === instanceId); }
