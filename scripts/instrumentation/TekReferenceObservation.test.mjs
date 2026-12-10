// Fake identification reports cannot confer operational status or permission.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { tekReferenceObservation } from './TekReferenceObservation.mjs';

test('DPO2004B USB report maps to the existing DMS with unknown authorization', () => {
  const report = { device: '/dev/usbtmc0', identity: { manufacturer: 'TEKTRONIX', model: 'DPO2004B', serial: 'C123' } };
  const item = tekReferenceObservation(report), service = createApplicationDeviceService({});
  try {
    const provider = service.trusted.registryAdmin.registerProvider({ id: 'engineering.tek-usb', name: 'Engineering observation', interfaceVersion: '1.0', origins: ['physical'], transports: ['transport.usb'], implementationTypes: [], operations: [], discovery: 'none' });
    provider.registerAdapter({ id: 'observe', name: 'Observation only', interfaceVersion: '1.0' });
    const registered = provider.registerDevice('observe', item.descriptor, item.state), snapshot = service.consumer.get(registered.runtimeId);
    assert.equal(snapshot.descriptor.classifications[0], 'device.measurement.oscilloscope'); assert.equal(snapshot.descriptor.channels.length, 4);
    assert.equal(snapshot.state.authorization, 'unknown'); assert.equal(snapshot.state.connection, 'unknown');
    assert.ok(snapshot.descriptor.channels.every(channel => channel.capabilities[0].support === 'potential'));
    assert.throws(() => tekReferenceObservation({ ...report, device: '/dev/tty0' }));
  } finally { service.dispose(); }
});
