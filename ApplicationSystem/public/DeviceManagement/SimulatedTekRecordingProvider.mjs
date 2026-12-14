// Nodevision/ApplicationSystem/public/DeviceManagement/SimulatedTekRecordingProvider.mjs
// This module provides synthetic Tektronix waveform acquisition for integration tests.
// Hardware-free DMS provider using the shared Tek adapter and deterministic query replies.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { createTekUsbTmcAcquisitionAdapter } from '../Instrumentation/TekUsbTmcAcquisitionAdapter.mjs';
import { createFakeTekReplies } from '../Instrumentation/FakeTekReplies.mjs';

export function createSimulatedTekRecordingProvider() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin, providerId = 'simulation.tek-dpo2004b', adapterId = 'usb-simulation';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated Tektronix', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated USBTMC', interfaceVersion: '1.0' });
  const cap = 'acquisition.sampled-signal', identity = { providerId, runtimeId: 'simulated-tek' };
  const channels = ['ch1', 'ch2'].map(id => ({ id, direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }));
  const registered = provider.registerDevice(adapterId, { schemaVersion: '1.0', identity, name: 'Simulated Tektronix DPO2004B (DMS)', manufacturer: 'TEKTRONIX', model: 'DPO2004B', serialNumber: 'FAKE-SIMULATION', origin: 'simulated', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels },
    { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: channels.map(({ id }) => ({ id, availability: 'available' })) });
  const owner = admin.createSession('Simulated WAV editor'), principal = admin.createPrincipal(owner, 'WAV editor');
  const consumer = service.trusted.createBoundConsumer(principal, providerId);
  admin.decide(consumer.requestInventory(), 'granted');
  const catalog = createAuthorizedRecordingCatalog(consumer), runtimeId = registered.runtimeId;
  function createProvider() {
    let bridge;
    return Object.freeze({
      prepare({ settings, frames, onUpdate, onSamples }) {
        const channelId = settings.channelIds[0], channel = channelId.toUpperCase();
        if (settings.channelIds.length !== 1 || !['CH1', 'CH2'].includes(channel) || frames < 16 || frames > 100000 || settings.sampleRate < 1000 || settings.sampleRate > 250000000) throw Error('Simulated Tek capture requires one channel, 16–100000 samples and a 1 kHz–250 MHz rate.');
        const replies = createFakeTekReplies({ channel, sampleRate: settings.sampleRate, frames }), encoder = new TextEncoder();
        // This injected service has no filesystem, process, USB, network, or physical-device operations.
        const transportService = Object.freeze({ async open({ signal }) {
          let closed = false;
          return Object.freeze({ get cleanupStatus() { return closed ? 'closed' : 'open'; }, get authorizationCurrent() { return true; },
            async request(command, options = {}) {
              if (closed || signal.aborted || options.signal?.aborted || !Object.hasOwn(replies, command)) throw Error('Simulated USBTMC request unavailable.');
              const value = replies[command], bytes = value instanceof Uint8Array ? value : encoder.encode(`${value}\n`);
              if (bytes.length > options.limit) throw Error('Simulated response exceeds its reviewed bound.');
              return bytes.slice();
            }, async dispose() { closed = true; } });
        } });
        bridge = createTekUsbTmcAcquisitionAdapter({ providerId, adapterId, runtimeId, channelId, channel, service: transportService,
          binding: Object.freeze({}), servicePrincipal: principal, expectedOrigin: 'simulated' });
        const acquisitionPrincipal = admin.createPrincipal(owner, 'Simulated WAV acquisition');
        let review;
        try { review = service.trusted.prepareAcquisitionReview({ principal: acquisitionPrincipal, runtimeId, adapter: bridge.adapter, onUpdate, onSamples,
          configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'V', mode: 'finite', maxFrames: frames, encoding: 'float64', timing: settings.timing } }); }
        catch (error) { admin.disposePrincipal(acquisitionPrincipal); throw error; }
        let disposed = false;
        return Object.freeze({ get state() { return review.state; }, description: review.description, decide: decision => review.decide(decision), revoke: () => review.revoke(),
          dispose() { if (disposed) return; disposed = true; review.dispose(); admin.disposePrincipal(acquisitionPrincipal); } });
      },
      captureMetadata(session) {
        const capture = bridge.getCapture(session);
        return { sourceDevice: 'Simulated Tektronix DPO2004B', instrumentIdentity: capture.identity, calibration: capture.waveform.calibration };
      }
    });
  }
  return Object.freeze({ catalog, runtimeId, createProvider,
    configure(settings, selected) {
      const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId);
      if (!choice || selected.channels.length !== 1) throw Error('Select one available simulated scope channel.');
      const channelId = choice.channels[selected.channels[0]], frames = Math.round(settings.sampleRate * settings.duration);
      if (!channelId || !Number.isSafeInteger(frames) || frames < 16 || frames > 100000) throw Error('Select a simulated capture of 16–100000 frames.');
      return { ...settings, channelIds: [channelId], channels: 1, unit: 'V', timing: { interval: 1 / settings.sampleRate, origin: -frames / settings.sampleRate / 4 },
        unitsPerFullScale: settings.unitsPerFullScale, rateMode: settings.rateMode };
    },
    dispose() { catalog.dispose(); provider.deregister(); service.dispose(); }
  });
}
