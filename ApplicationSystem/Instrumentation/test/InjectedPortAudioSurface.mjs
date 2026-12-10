// Nodevision/ApplicationSystem/Instrumentation/test/InjectedPortAudioSurface.mjs
// This hardware-free browser fixture is injected only into a source test build.
import { createSimulatedSampledSignalAdapter } from '../../public/DeviceManagement/SimulatedSampledSignalAdapter.mjs';

export function createPortAudioSurfaceProvider({ service }) {
  const providerId = 'test.portaudio', adapterId = 'fake-input';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Injected simulated PortAudio', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  provider.registerAdapter({ id: adapterId, name: 'Hardware-free injected input', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'test-portaudio' }, channels = [0, 1].map(i => ({ id: `input-${i + 1}`, direction: 'input', unit: 'normalized', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }));
  const descriptor = { schemaVersion: '1.0', identity, name: 'Injected PortAudio fixture', origin: 'simulated', classifications: ['device.audio.input'], capabilities: [], channels };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: channels.map(c => ({ id: c.id, availability: 'available' })) };
  const registered = provider.registerDevice(adapterId, descriptor, state), runtimeId = registered.runtimeId;
  let disposed = false;
  const catalog = Object.freeze({
    list() { const value = service.consumer.get(runtimeId); if (!value) return []; return [{ id: runtimeId, instanceId: `${providerId}:${runtimeId}:${value.descriptorRevision}`, name: value.descriptor.name, origin: 'simulated', availability: value.state.availability, channels: value.descriptor.channels.map(c => c.id) }]; },
    subscribe(listener) { return service.consumer.subscribe(event => { if (event.device?.descriptor.identity.runtimeId === runtimeId) listener(event); }); }
  });
  window.__nvTestPortAudio = Object.freeze({ disconnect() {
    const old = service.consumer.get(runtimeId).state;
    provider.updateState(runtimeId, { ...old, revision: old.revision + 1, observedAt: Math.max(Date.now(), old.observedAt), availability: 'unavailable', connection: 'disconnected', operation: 'inactive', capabilities: [], channels: old.channels.map(c => ({ id: c.id, availability: 'unavailable' })) });
  } });
  return Object.freeze({ simulatedOnly: true, catalog, async refresh() {}, async prepare(id, count) {
    if (disposed || id !== runtimeId || ![1, 2].includes(count) || catalog.list()[0]?.availability !== 'available') throw Error('Injected input unavailable');
    const channelIds = channels.slice(0, count).map(c => registered.channels[c.id]); let valid = true, unsubscribe = () => {};
    const binding = Object.freeze({ get valid() { return valid; }, selection: Object.freeze({ label: descriptor.name, channelIds }),
      subscribeInvalidation(listener) { unsubscribe = catalog.subscribe(() => { if (catalog.list()[0]?.availability !== 'available') { valid = false; listener(); } }); },
      dispose() { valid = false; unsubscribe(); } });
    const adapter = createSimulatedSampledSignalAdapter({ providerId, adapterId, batchSize: 128, signals: channelIds.map((_, i) => ({ shape: 'sine', amplitude: i ? .1 : .2, frequency: 200 + i * 100 })) });
    return { binding, channelIds, adapter };
  }, dispose() { if (!disposed) { disposed = true; delete window.__nvTestPortAudio; provider.deregister(); } } });
}
