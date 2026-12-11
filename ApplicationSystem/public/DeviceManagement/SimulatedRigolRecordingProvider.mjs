// Fake DHO804/DHO814 DMS inventory; its injected transport never opens hardware.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { createRigolDho800AcquisitionAdapter } from '../Instrumentation/RigolDho800AcquisitionAdapter.mjs';

export function createSimulatedRigolRecordingProvider() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin, providerId = 'simulation.rigol-dho800', adapterId = 'usb-simulation', cap = 'acquisition.sampled-signal';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated Rigol', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated USBTMC', interfaceVersion: '1.0' });
  const devices = new Map();
  for (const model of ['DHO804', 'DHO814']) {
    const identity = { providerId, runtimeId: `simulation-${model}` }, serial = `FAKE-${model}`;
    const channels = [1, 2, 3, 4].map(index => ({ id: `ch${index}`, direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }));
    const registered = provider.registerDevice(adapterId, { schemaVersion: '1.0', identity, name: `Simulated Rigol ${model} (DMS)`, manufacturer: 'RIGOL TECHNOLOGIES', model, serialNumber: serial, origin: 'simulated', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels },
      { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: channels.map(({ id }) => ({ id, availability: 'available' })) });
    devices.set(registered.runtimeId, { model, serial });
  }
  const owner = admin.createSession('Simulated Rigol WAV editor'), principal = admin.createPrincipal(owner, 'WAV editor');
  const consumer = service.trusted.createBoundConsumer(principal, providerId); admin.decide(consumer.requestInventory(), 'granted');
  const catalog = createAuthorizedRecordingCatalog(consumer);
  function createProvider(choice) {
    const device = devices.get(choice.id); if (!device) throw Error('Simulated Rigol device is unavailable.'); let bridge;
    return Object.freeze({
      prepare({ settings, frames, onUpdate, onSamples }) {
        const channelId = settings.channelIds[0], channel = channelId.toUpperCase();
        if (settings.channelIds.length !== 1 || !/^CH[1-4]$/.test(channel) || frames < 16 || frames > 1000 || settings.sampleRate < 1000 || settings.sampleRate > 768000) throw Error('Simulated Rigol requires one channel, 16–1000 points and a 1–768 kHz rate.');
        const raw = Uint8Array.from({ length: frames }, (_, i) => Math.round(128 + 50 * Math.sin(2 * Math.PI * 100 * i / settings.sampleRate)));
        const encoder = new TextEncoder(), digits = String(frames), header = encoder.encode(`#${digits.length}${digits}`), block = new Uint8Array(header.length + frames + 1);
        block.set(header); block.set(raw, header.length); block[block.length - 1] = 10;
        const responses = { '*IDN?': `RIGOL TECHNOLOGIES,${device.model},${device.serial},SIMULATED`, ':TRIG:STAT?': 'STOP', ':WAV:SOUR?': `CHAN${channel.slice(2)}`, ':WAV:MODE?': 'NORM', ':WAV:FORM?': 'BYTE',
          ':WAV:PRE?': `0,0,${frames},1,${1 / settings.sampleRate},${-frames / settings.sampleRate / 4},0,0.02,0,128`, ':WAV:DATA?': block };
        const transport = Object.freeze({ async open({ signal }) {
          let closed = false;
          return Object.freeze({ get cleanupStatus() { return closed ? 'closed' : 'open'; }, get authorizationCurrent() { return true; },
            async request(command, options = {}) { if (closed || signal.aborted || options.signal?.aborted || !Object.hasOwn(responses, command)) throw Error('Simulated Rigol request unavailable.');
              const value = responses[command], bytes = value instanceof Uint8Array ? value : encoder.encode(`${value}\n`); if (bytes.length > options.limit) throw Error('Simulated Rigol response exceeds its bound.'); return bytes.slice(); },
            async dispose() { closed = true; } });
        } });
        bridge = createRigolDho800AcquisitionAdapter({ providerId, adapterId, runtimeId: choice.id, channelId, channel, ...device, service: transport, binding: Object.freeze({}), servicePrincipal: principal, expectedOrigin: 'simulated' });
        const acquisitionPrincipal = admin.createPrincipal(owner, 'Simulated Rigol acquisition'); let review;
        try { review = service.trusted.prepareAcquisitionReview({ principal: acquisitionPrincipal, runtimeId: choice.id, adapter: bridge.adapter, onUpdate, onSamples,
          configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'V', mode: 'finite', maxFrames: frames, encoding: 'float64', timing: settings.timing } }); }
        catch (error) { admin.disposePrincipal(acquisitionPrincipal); throw error; }
        let disposed = false;
        return Object.freeze({ get state() { return review.state; }, description: review.description, decide: decision => review.decide(decision), revoke: () => review.revoke(),
          dispose() { if (disposed) return; disposed = true; review.dispose(); admin.disposePrincipal(acquisitionPrincipal); } });
      },
      captureMetadata(session) { const capture = bridge.getCapture(session); return { sourceDevice: `Simulated Rigol ${device.model}`, instrumentIdentity: capture.identity, calibration: capture.waveform.calibration,
        qualification: 'Simulated NORM/BYTE stopped-screen transfer; physical behavior and trigger relationship unverified.' }; }
    });
  }
  return Object.freeze({ catalog, createProvider,
    configure(settings, selected) {
      const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId);
      if (!choice || selected.channels.length !== 1) throw Error('Select one available simulated Rigol channel.');
      const channelId = choice.channels[selected.channels[0]], frames = Math.round(settings.sampleRate * settings.duration);
      if (!channelId || !Number.isSafeInteger(frames) || frames < 16 || frames > 1000) throw Error('Select a simulated Rigol capture of 16–1000 points.');
      return { ...settings, channelIds: [channelId], channels: 1, unit: 'V', timing: { interval: 1 / settings.sampleRate, origin: -frames / settings.sampleRate / 4 } };
    },
    dispose() { catalog.dispose(); provider.deregister(); service.dispose(); }
  });
}
