// Nodevision/ApplicationSystem/Instrumentation/test/TekUsbTmcFixture.mjs
// This fixture registers a synthetic physical descriptor and never opens a device.
import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createLinuxUsbTmcDiscovery } from '../LinuxUsbTmcDiscovery.mjs';

export const endpoint = Object.freeze({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'FAKE' });
export function setup() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin;
  const provider = service.trusted.registryAdmin.registerProvider({ id: 'instrument.tek-test', name: 'Fake physical candidate', interfaceVersion: '1.0', origins: ['physical'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: 'usbtmc', name: 'Fake endpoint', interfaceVersion: '1.0' });
  const identity = { providerId: 'instrument.tek-test', runtimeId: 'fake-physical' }, cap = 'acquisition.sampled-signal';
  const descriptor = { schemaVersion: '1.0', identity, name: 'Fake candidate', manufacturer: 'TEKTRONIX', model: 'DPO2004B', serialNumber: 'FAKE', origin: 'physical', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels: [{ id: 'ch1', direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] };
  const registered = provider.registerDevice('usbtmc', descriptor, state), owner = admin.createSession('Fake USBTMC'), principal = admin.createPrincipal(owner, 'Fake scope');
  const channelId = registered.channels.ch1, runtimeId = registered.runtimeId;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => endpoint });
  function grant(name, accessMode) {
    const request = service.consumer.permissions.request(principal, { target: 'device', runtimeId, channelId, capability: cap, operation: name, accessMode }, { duration: 'session' });
    return admin.decide(request, 'granted').ruleId;
  }
  return { service, admin, provider, principal, channelId, runtimeId, discovery, grant };
}
