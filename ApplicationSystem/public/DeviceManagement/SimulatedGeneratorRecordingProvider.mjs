// DMS-monitored synthetic generator samples. No output-control or hardware operation is provided.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { createSimulatedSampledSignalAdapter } from './SimulatedSampledSignalAdapter.mjs';

export function createSimulatedGeneratorRecordingProvider() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin, providerId = 'simulation.generator-monitor', adapterId = 'synthetic-monitor', cap = 'acquisition.sampled-signal';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated generator monitor', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Synthetic sampled signal', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'synthetic-generator-monitor' }, channels = [{ id: 'monitor', direction: 'input', unit: 'normalized', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }];
  const registered = provider.registerDevice(adapterId, { schemaVersion: '1.0', identity, name: 'Simulated generator monitor (DMS)', origin: 'simulated', classifications: ['device.measurement.function-generator'], capabilities: [], channels },
    { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: [{ id: 'monitor', availability: 'available' }] });
  const owner = admin.createSession('Simulated generator monitor'), principal = admin.createPrincipal(owner, 'WAV editor');
  const consumer = service.trusted.createBoundConsumer(principal, providerId); admin.decide(consumer.requestInventory(), 'granted'); const catalog = createAuthorizedRecordingCatalog(consumer);
  function createProvider() {
    return Object.freeze({ prepare({ settings, frames, onUpdate, onSamples }) {
      if (!['sine', 'square', 'silence', 'constant'].includes(settings.shape) || !Number.isFinite(settings.frequency) || settings.frequency < 0 || !Number.isFinite(settings.amplitude) || settings.amplitude < 0 || settings.amplitude > 1) throw Error('Invalid simulated generator signal.');
      const adapter = createSimulatedSampledSignalAdapter({ providerId, adapterId, signals: [{ shape: settings.shape, frequency: settings.frequency, amplitude: settings.amplitude, offset: settings.shape === 'constant' ? settings.amplitude : 0 }] });
      const acquisitionPrincipal = admin.createPrincipal(owner, 'Simulated generator acquisition'); let review;
      try { review = service.trusted.prepareAcquisitionReview({ principal: acquisitionPrincipal, runtimeId: registered.runtimeId, adapter, onUpdate, onSamples,
        configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'normalized', mode: 'finite', maxFrames: frames, encoding: 'float32' } }); }
      catch (error) { admin.disposePrincipal(acquisitionPrincipal); throw error; }
      let disposed = false;
      return Object.freeze({ get state() { return review.state; }, description: review.description, decide: decision => review.decide(decision), revoke: () => review.revoke(),
        dispose() { if (disposed) return; disposed = true; review.dispose(); admin.disposePrincipal(acquisitionPrincipal); } });
    } });
  }
  return Object.freeze({ catalog, createProvider,
    configure(settings, selected) {
      const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId);
      if (!choice || selected.channels.length !== 1 || selected.channels[0] !== 0) throw Error('Select the simulated generator monitor channel.');
      return { ...settings, channels: 1, channelIds: [registered.channels.monitor], unit: 'normalized' };
    },
    dispose() { catalog.dispose(); provider.deregister(); service.dispose(); }
  });
}
