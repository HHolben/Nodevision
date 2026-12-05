// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.test.mjs
// Fake sysfs metadata tests selection and device-node replacement without opening hardware.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';

const item = () => ({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/test/usb/1', vendor: '0699', product: '039b', serial: 'fake-serial' });
test('discovery returns opaque selections and rejects replacement and stale generations', async () => {
  let current = item();
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['../passwd', 'usbtmc0', 'usbtmc00'], inspect: async () => current });
  const [device] = await discovery.refresh(); assert.deepEqual(Object.keys(device).sort(), ['access', 'driver', 'id', 'interfaceNumber', 'manufacturer', 'model', 'product', 'serialPresent', 'vendor']);
  assert.equal(device.access, 'unknown');
  assert.equal((await discovery.resolve(device.id)).node, '/dev/usbtmc0');
  current = { ...current, nodeInode: 99 }; await assert.rejects(discovery.resolve(device.id), /changed/);
  const [next] = await discovery.refresh(); await discovery.refresh(); await assert.rejects(discovery.resolve(next.id), /stale/);
  discovery.dispose(); await assert.rejects(discovery.resolve(next.id), /stale/);
});

test('metadata changes invalidate a selected endpoint without claiming device access', async () => {
  let current = { ...item(), manufacturer: 'Tektronix', model: 'DPO2004B', interfaceNumber: '00', driver: 'usbtmc' };
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => current });
  const [device] = await discovery.refresh();
  assert.equal(device.manufacturer, 'Tektronix'); assert.equal(device.driver, 'usbtmc'); assert.equal(device.access, 'unknown');
  current = { ...current, driver: null }; await assert.rejects(discovery.resolve(device.id), /changed/); discovery.dispose();
});
test('malformed backend paths are never selectable', async () => {
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => ({ ...item(), node: '/etc/passwd' }) });
  assert.deepEqual(await discovery.refresh(), []); discovery.dispose();
});


test('refresh immediately invalidates old selections even while enumeration is pending', async () => {
  let resolveList, calls = 0;
  const discovery = createLinuxUsbTmcDiscovery({ list: () => ++calls === 1 ? Promise.resolve(['usbtmc0']) : new Promise(resolve => { resolveList = resolve; }), inspect: async () => item() });
  const [device] = await discovery.refresh(), pending = discovery.refresh();
  await assert.rejects(discovery.resolve(device.id), /stale/); resolveList([]); await pending; discovery.dispose();
});
