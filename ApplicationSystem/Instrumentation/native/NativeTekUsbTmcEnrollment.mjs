// Nodevision/ApplicationSystem/Instrumentation/native/NativeTekUsbTmcEnrollment.mjs
// This module binds a reviewed USB observation to a query-only Tek acquisition.
import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from '../../public/DeviceManagement/AuthorizedRecordingCatalog.mjs';
import { createTekUsbTmcAcquisitionAdapter } from '../../public/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs';
import { createTekUsbTmcService } from '../TekUsbTmcSession.mjs';

// Called only after enrollment review; no endpoint is opened during enrollment.
export async function createNativeTekUsbTmcEnrollment({ discovery, endpointId, openEndpoint, expectedInspection } = {}) {
  if (typeof discovery?.resolve !== 'function' || typeof endpointId !== 'string' || typeof openEndpoint !== 'function') throw TypeError('Trusted USBTMC dependencies are required.');
  const endpoint = await discovery.resolve(endpointId);
  if (endpoint.vendor !== '0699' || endpoint.product !== '039b' || endpoint.driver !== 'usbtmc' || !/^[0-9a-f]{2}$/i.test(endpoint.interfaceNumber || '') || !/^[\x20-\x7e]{1,80}$/.test(endpoint.serial || '')) throw Error('A uniquely identified supported USBTMC endpoint is required.');
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin, providerId = 'instrument.tek-dpo2004b', adapterId = 'usbtmc', cap = 'acquisition.sampled-signal';
  let registration, catalog, manager, disposed = false, timer;
  try {
    registration = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Reviewed Tektronix USBTMC', interfaceVersion: '1.0', origins: ['physical'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
    registration.registerAdapter({ id: adapterId, name: 'Query-only USBTMC', interfaceVersion: '1.0' });
    const identity = { providerId, runtimeId: 'reviewed-tek' }, channels = ['ch1', 'ch2', 'ch3', 'ch4'].map(id => ({ id, direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }));
    const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: channels.map(({ id }) => ({ id, availability: 'available' })) };
    const registered = registration.registerDevice(adapterId, { schemaVersion: '1.0', identity, name: `USB Tektronix candidate (serial ${endpoint.serial}; model verified on acquisition)`, manufacturer: 'TEKTRONIX', model: 'DPO2004B', serialNumber: endpoint.serial, origin: 'physical', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels }, state);
    const runtimeId = registered.runtimeId, owner = admin.createSession('Reviewed USBTMC enrollment'), inventoryPrincipal = admin.createPrincipal(owner, 'Recording inventory');
    const consumer = service.trusted.createBoundConsumer(inventoryPrincipal, providerId); admin.decide(consumer.requestInventory(), 'granted'); catalog = createAuthorizedRecordingCatalog(consumer);
    manager = createTekUsbTmcService({ registry: service.consumer, permissionAdmin: admin, discovery, openEndpoint, resolveRegisteredIdentity: id => !disposed && id === runtimeId ? { serial: endpoint.serial } : null });
    const bindings = new Map();
    for (const { id } of channels) bindings.set(registered.channels[id], await manager.bind({ runtimeId, channelId: registered.channels[id], endpointId }));
    if (await discovery.resolve(endpointId) !== endpoint) throw Error('USBTMC endpoint changed during enrollment.');
    let unavailable = false, checking = false;
    function invalidate() {
      if (unavailable || disposed) return; unavailable = true;
      registration.updateState(runtimeId, { ...state, runtimeId, revision: 2, observedAt: Math.max(Date.now(), state.observedAt), availability: 'unavailable', connection: 'disconnected', operation: 'inactive', capabilities: [], channels: channels.map(({ id }) => ({ id: registered.channels[id], availability: 'unavailable' })) });
    }
    async function verify() {
      try { if (disposed || unavailable || await discovery.resolve(endpointId) !== endpoint || disposed || unavailable) throw Error('USBTMC endpoint changed or disappeared.'); }
      catch (error) { invalidate(); throw error; }
    }
    timer = setInterval(() => { if (checking) { invalidate(); return; } checking = true; void verify().catch(() => {}).finally(() => { checking = false; }); }, 2000); timer.unref?.();
    function createProvider() {
      let bridge;
      return Object.freeze({
        verify,
        prepare({ settings, frames, onUpdate, onSamples }) {
          if (disposed) throw Error('USBTMC enrollment is disposed.');
          const channelId = settings.channelIds[0], binding = bindings.get(channelId);
          if (!binding || settings.channelIds.length !== 1 || frames < 16 || frames > 100000) throw Error('A supported single channel and 16–100000 samples are required.');
          const principal = admin.createPrincipal(owner, 'Reviewed USB waveform acquisition'), transportPrincipal = admin.createPrincipal(owner, 'Reviewed USB query transport');
          bridge = createTekUsbTmcAcquisitionAdapter({ providerId, adapterId, runtimeId, channelId, channel: channelId.toUpperCase(), service: manager, binding, servicePrincipal: transportPrincipal, expectedInspection });
          let review;
          try { review = service.trusted.prepareAcquisitionReview({ principal, runtimeId, adapter: bridge.adapter, onUpdate, onSamples,
            configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'V', mode: 'finite', maxFrames: frames, encoding: 'float64', timing: settings.timing } }); }
          catch (error) { admin.disposePrincipal(principal); admin.disposePrincipal(transportPrincipal); throw error; }
          let released = false;
          return Object.freeze({ get state() { return review.state; }, description: review.description,
            decide(decision) {
              if (decision === 'approve') for (const [operation, accessMode] of [['command', 'execute'], ['inspection', 'read'], ['acquisition', 'read']]) {
                const request = service.consumer.permissions.request(transportPrincipal, { target: 'device', runtimeId, channelId, capability: cap, operation, accessMode }, { duration: 'session' }); admin.decide(request, 'granted');
              }
              return review.decide(decision);
            }, revoke: () => review.revoke(),
            dispose() { if (released) return; released = true; review.dispose(); admin.disposePrincipal(principal); admin.disposePrincipal(transportPrincipal); } });
        },
        captureMetadata(session) { const capture = bridge.getCapture(session); return { sourceDevice: 'Tektronix DPO2004B', instrumentIdentity: capture.identity, calibration: capture.waveform.calibration }; },
        captureWaveform(session) { return bridge.getCapture(session); }
      });
    }
    return Object.freeze({ catalog, createProvider,
      configure(settings, selected) {
        const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId && item.availability === 'available');
        const channelId = selected.channels?.length === 1 && choice?.channels[selected.channels[0]], frames = Math.round(settings.sampleRate * settings.duration);
        if (disposed || !channelId || !Number.isSafeInteger(frames) || frames < 16 || frames > 100000 || !Number.isFinite(settings.sampleRate) || settings.sampleRate < 1000 || settings.sampleRate > 250000000 || !Number.isFinite(settings.timing?.origin) || settings.timing?.interval !== 1 / settings.sampleRate) throw Error('Select one channel and explicitly provide the reviewed waveform timing and length.');
        return { ...settings, channels: 1, channelIds: [channelId], unit: 'V', timing: { interval: settings.timing.interval, origin: settings.timing.origin } };
      },
      async dispose() { if (disposed) return; disposed = true; clearInterval(timer); catalog.dispose(); const result = await manager.dispose(); registration.deregister(); service.dispose(); if (result.cleanup !== 'confirmed') throw Error('USBTMC cleanup is unconfirmed.'); }
    });
  } catch (error) { clearInterval(timer); catalog?.dispose(); await manager?.dispose(); registration?.deregister(); service.dispose(); throw error; }
}
