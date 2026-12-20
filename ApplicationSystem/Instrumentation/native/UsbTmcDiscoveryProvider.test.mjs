import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxUsbTmcDiscovery } from '../LinuxUsbTmcDiscovery.mjs';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { createUsbTmcDiscoveryProvider } from './UsbTmcDiscoveryProvider.mjs';
import { createNativeUsbRecordingDiscovery } from '../../public/DeviceManagement/NativeUsbRecordingDiscovery.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createSimulatedTekRecordingProvider } from '../../public/DeviceManagement/SimulatedTekRecordingProvider.mjs';

test('authorized refresh projects fake USB endpoints without opening or enrolling them', async () => {
  let calls = 0, grantDiscovery = false, present = true;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => { calls++; return present ? ['usbtmc0'] : []; },
    inspect: async () => ({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'private-serial', manufacturer: 'Tektronix', model: 'DPO2004B', interfaceNumber: '00', driver: 'usbtmc' }) });
  const provider = createUsbTmcDiscoveryProvider({ discovery }), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}),
    authorize: ({ operation }) => operation !== 'discover' || grantDiscovery, review: () => { throw Error('No acquisition review should occur.'); } });
  const connection = await service.connect({});
  try {
    assert.deepEqual(await connection.inventory(), []); await assert.rejects(connection.discover(), /denied/); assert.equal(calls, 0);
    grantDiscovery = true; const [device] = await connection.discover(); assert.equal(calls, 1);
    assert.equal(device.origin, 'physical'); assert.equal(device.availability, 'needs-enrollment'); assert.equal(device.authorization, 'unknown');
    assert.match(device.name, /Tektronix DPO2004B/); assert.deepEqual(device.channels, []);
    assert.doesNotMatch(JSON.stringify(device), /private-serial|\/dev\/|\/sys\//);
    await assert.rejects(connection.prepare({ source: device.id, instanceId: device.instanceId, channels: [0], settings: { sampleRate: 8000, duration: .01 } }), /unavailable/);
    const [replacement] = await connection.discover(); assert.notEqual(replacement.instanceId, device.instanceId);
    present = false; assert.deepEqual(await connection.discover(), []); assert.deepEqual(await connection.inventory(), []);
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('browser catalog projection accepts native observations only as unavailable candidates', async () => {
  const id = 'a'.repeat(48), native = { discover: async () => [{ id: `usbtmc-${id}`, instanceId: `usbtmc-discovery:${id}`, name: 'USB instrument', origin: 'physical', availability: 'needs-enrollment', channels: [], adapterImplemented: true }] };
  const projection = createNativeUsbRecordingDiscovery({ client: native }); let notifications = 0;
  const unsubscribe = projection.catalog.subscribe(() => notifications++);
  try {
    const [device] = await projection.refresh(); assert.equal(device.availability, 'needs-enrollment'); assert.deepEqual(device.channels, []); assert.equal(notifications, 2);
    native.discover = async () => [{ id: `usbtmc-${id}`, instanceId: `usbtmc-discovery:${id}`, name: 'USB instrument', origin: 'physical', availability: 'available', channels: ['ch1'] }];
    await assert.rejects(projection.refresh(), /Invalid USB observation/); assert.deepEqual(projection.catalog.list(), []);
  } finally { unsubscribe(); projection.dispose(); }
});

test('discovery requires both discovery and inventory policy and rejects concurrent refresh', async () => {
  let allowInventory = false, release;
  const provider = createUsbTmcDiscoveryProvider({ discovery: { refresh: () => new Promise(resolve => { release = resolve; }), dispose() {} } });
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: ({ operation }) => operation !== 'inventory' || allowInventory, review: () => true });
  const connection = await service.connect({});
  try {
    const refresh = connection.discover(); while (!release) await new Promise(resolve => setTimeout(resolve, 0));
    await assert.rejects(connection.discover(), /refreshing/); release([]); await assert.rejects(refresh, /denied/);
    allowInventory = true; release = null; const next = connection.discover(); while (!release) await new Promise(resolve => setTimeout(resolve, 0)); release([]); assert.deepEqual(await next, []);
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('USB refresh cannot invalidate a different connection’s active review', async () => {
  let scans = 0; const mic = createSimulatedPortAudioRecordingProvider();
  const usb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { scans++; return []; }, dispose() {} } });
  const service = createNativeAcquisitionService({ providers: [mic, usb], authenticate: () => ({}), authorize: () => true, review: () => true });
  const first = await service.connect({}), second = await service.connect({});
  try {
    const [choice] = await first.inventory(); await first.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    await assert.rejects(second.discover(), /Finish acquisition/); assert.equal(scans, 0);
    await first.disposeSession(); await second.discover(); assert.equal(scans, 1);
  } finally { await first.close(); await second.close(); await service.shutdown(); mic.dispose(); usb.dispose(); }
});

test('native service observations feed the same catalog interface used by the recording toolbar', async () => {
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => ({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'synthetic' }) });
  const provider = createUsbTmcDiscoveryProvider({ discovery }), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  const connection = await service.connect({}), projection = createNativeUsbRecordingDiscovery({ client: connection });
  try {
    const [choice] = await projection.refresh(); assert.match(choice.name, /USB instrument \(USB 0699:039b\)/); assert.equal(choice.availability, 'needs-enrollment');
    assert.deepEqual(projection.catalog.list().map(item => item.id), [choice.id]);
  } finally { projection.dispose(); await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('USB enrollment needs trusted review, is connection owned, and disposes its provider', async () => {
  let approve = false, opened = 0, released = 0;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => ({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'synthetic' }) });
  const usb = createUsbTmcDiscoveryProvider({ discovery });
  const service = createNativeAcquisitionService({ providers: [usb], authenticate: () => ({}), authorize: () => true, review: () => true, reviewEnrollment: () => approve,
    enrollDevice: ({ candidate, provider }) => { opened++; const tek = createSimulatedTekRecordingProvider(); return { ready: provider.resolveCandidate(candidate.id, candidate.instanceId).then(() => tek), dispose() { released++; tek.dispose(); } }; } });
  const first = await service.connect({}), second = await service.connect({});
  try {
    const [choice] = await first.discover();
    await assert.rejects(first.enroll({ source: choice.id, instanceId: choice.instanceId }), /denied/); assert.equal(opened, 0);
    approve = true; const [registered] = await first.enroll({ source: choice.id, instanceId: choice.instanceId }); assert.equal(opened, 1); assert.equal(registered.origin, 'simulated');
    assert.equal((await first.inventory()).length, 2); assert.equal((await second.inventory()).length, 1);
    await assert.rejects(second.discover(), /Finish acquisition/); await first.unenroll(); assert.equal(released, 1);
    await assert.rejects(first.enroll({ source: choice.id, instanceId: 'stale' }), /unavailable/);
  } finally { await first.close(); await second.close(); await service.shutdown(); usb.dispose(); }
});

test('disconnect during enrollment opening disposes the handle and prevents later access', async () => {
  let opened, release; const opening = new Promise(resolve => { opened = resolve; }); let disposals = 0;
  const usb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { return [{ id: 'b'.repeat(48), vendor: '0699', product: '039b' }]; }, async resolve() { return {}; }, dispose() {} } });
  const service = createNativeAcquisitionService({ providers: [usb], authenticate: () => ({}), authorize: () => true, review: () => true, reviewEnrollment: () => true,
    enrollDevice() { opened(); return { ready: new Promise(resolve => { release = resolve; }), dispose() { disposals++; } }; } });
  const first = await service.connect({}), second = await service.connect({});
  try {
    const [choice] = await first.discover(); const pending = first.enroll({ source: choice.id, instanceId: choice.instanceId });
    const rejected = assert.rejects(pending, /cancelled|denied/); await opening; await first.close(); await rejected; assert.equal(disposals, 1);
    await assert.rejects(second.discover(), /cleanup/); release?.(null);
  } finally { await first.close(); await second.close(); await service.shutdown(); usb.dispose(); }
});
