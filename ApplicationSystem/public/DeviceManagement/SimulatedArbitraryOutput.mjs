// A virtual arbitrary generator enrolled in the existing DMS output session.
// This provider has no physical transport or command surface.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { validateOutputCapabilities } from './SignalOutputDeviceContract.mjs';

export const simulatedArbitraryCapabilities = validateOutputCapabilities({ manufacturer: 'Nodevision', model: 'Simulated arbitrary generator', firmware: 'simulation', channels: ['CH1'], waveformTypes: ['arbitrary'], maxSamples: 100000, minSampleRate: 1, maxSampleRate: 1000000, bits: 14, minVoltage: -5, maxVoltage: 5, maxVpp: 10, loads: ['high impedance'], modes: ['continuous'] });
export function createSimulatedArbitraryOutput({ maxSamples = simulatedArbitraryCapabilities.maxSamples } = {}) {
  if (!Number.isSafeInteger(maxSamples) || maxSamples < 1 || maxSamples > simulatedArbitraryCapabilities.maxSamples) throw Error('Invalid simulated waveform memory.');
  const capabilities = validateOutputCapabilities({ ...simulatedArbitraryCapabilities, maxSamples });
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin, providerId = 'instrument.virtual-arbitrary', adapterId = 'simulated-output', capability = 'generation.sampled-signal';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated arbitrary generator', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated arbitrary voltage output', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'virtual-awg' }, descriptor = { schemaVersion:'1.0', identity, name:simulatedArbitraryCapabilities.model, origin:'simulated', classifications:['device.measurement.function-generator'], capabilities:[], channels:[{ id:'ch1', direction:'output', unit:'V', representation:{kind:'sampled-signal'}, capabilities:[{id:capability,support:'adapter'}] }] }, state = { schemaVersion:'1.0', ...identity, revision:1, observedAt:Date.now(), availability:'available', connection:'connected', operation:'ready', authorization:'unknown', capabilities:[{id:capability,status:'available'}], channels:[{id:'ch1',availability:'available'}] };
  const owner = admin.createSession('Simulated output'), principal = admin.createPrincipal(owner, 'WAV playback');
  let registered, channelId, session, data, enabled = false, disposed = false, connected = false;
  const failures = new Set();
  const fail = name => { if (failures.delete(name)) throw Error(`Simulated ${name} communication failure.`); };
  const adapter = { providerId, adapterId,
    validate(config, channel) { if (channel !== channelId || !config || !(config.quantized instanceof Float64Array) || config.quantized.length < 1 || config.quantized.length > capabilities.maxSamples || !Number.isFinite(config.sampleRate) || config.sampleRate < capabilities.minSampleRate || config.sampleRate > capabilities.maxSampleRate || config.quantized.some(v => !Number.isFinite(v) || v < capabilities.minVoltage || v > capabilities.maxVoltage)) throw Error('Invalid simulated generator configuration.'); return config; },
    configure(config) { fail('upload'); if (enabled) throw Error('Disable output before upload.'); data = { ...config, quantized:config.quantized.slice() }; },
    enable() { fail('enable'); if (!data) throw Error('Upload a waveform first.'); enabled = true; },
    disable() { fail('disable'); enabled = false; }
  };
  function connect() { registered = provider.registerDevice(adapterId, descriptor, { ...state, observedAt:Date.now() }); channelId = registered.channels.ch1; session = service.trusted.openSampledSignalOutputSession({ principal, runtimeId:registered.runtimeId, channelId, adapter }); connected = true; }
  connect();
  const grant = (operation, duration = 'once') => { const request = service.consumer.permissions.request(principal, { target:'device', runtimeId:registered.runtimeId, channelId, capability, operation, accessMode:'write' }, { duration }); const result = admin.decide(request, 'granted'); if (result.status !== 'granted') throw Error('Simulated output approval was denied.'); };
  return Object.freeze({
    capabilities,
    get state() { return session.state; },
    get enabled() { return enabled; },
    get runtimeId() { return registered.runtimeId; },
    configureApproved(proposal) { if (disposed) throw Error('Generator is closed.'); grant('configuration'); session.configure(proposal); if (enabled) throw Error('Output state is unconfirmed.'); },
    enableApproved() { if (disposed) throw Error('Generator is closed.'); grant('enable-output', 'session'); session.enable(); if (!enabled) throw Error('Simulated output state could not be verified.'); },
    disable() { if (disposed) return; session.disable(); if (enabled) throw Error('Simulated output shutdown could not be verified.'); },
    failNext(operation) { if (!['upload','enable','disable'].includes(operation)) throw Error('Unknown simulated failure.'); failures.add(operation); },
    disconnect() { if (disposed || !connected) return; connected = false; provider.deregisterDevice(registered.runtimeId); },
    reconnect() { if (disposed || connected || enabled) throw Error('The simulated generator cannot reconnect yet.'); session.dispose(); data = undefined; connect(); },
    dispose() { if (disposed) return; session.dispose(); enabled = false; disposed = true; admin.disposePrincipal(principal); admin.disposeSession(owner); provider.deregister(); service.dispose(); }
  });
}
