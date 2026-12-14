// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativeTekUsbTmc.test.mjs
// These tests use synthetic discovery and USB replies without accessing hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxUsbTmcDiscovery } from '../LinuxUsbTmcDiscovery.mjs';
import { createFakeTekReplies } from '../../public/Instrumentation/FakeTekReplies.mjs';
import { createLinuxNativeTekUsbTmc } from './LinuxNativeTekUsbTmc.mjs';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';

const endpoint = { name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'FAKE-SIMULATION', manufacturer: 'Tektronix', model: 'DPO2004B', interfaceNumber: '00', driver: 'usbtmc' };
const wait = async connection => { for (let i = 0; i < 300; i++) { const state = await connection.status(); if (state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed') return; if (state.state === 'faulted') throw Error(state.reason); await new Promise(resolve => setTimeout(resolve, 5)); } throw Error('Acquisition timeout.'); };

test('reviewed physical USB binding uses query-only sessions and protected release with synthetic replies', async () => {
  let current = endpoint, openCount = 0, closeCount = 0, enrollmentApproved = false, releaseApproved = false;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => current });
  const replies = createFakeTekReplies({ channel: 'CH1', sampleRate: 250000000, frames: 100000 }), encoder = new TextEncoder();
  const usb = createLinuxNativeTekUsbTmc({ active: () => true, discovery, makeOpener: () => async () => {
    openCount++; let remaining;
    return { async write(bytes) { const query = new TextDecoder().decode(bytes).trim(); if (!Object.hasOwn(replies, query)) throw Error('Unexpected USB query.'); const value = replies[query]; remaining = value instanceof Uint8Array ? value : encoder.encode(`${value}\n`); },
      async read({ maxBytes }) { const bytes = remaining.slice(0, maxBytes); remaining = remaining.slice(bytes.length); return bytes; }, async close() { closeCount++; } };
  } });
  const service = createNativeAcquisitionService({ providers: [usb], authenticate: () => ({}), authorize: () => true,
    reviewEnrollment: () => enrollmentApproved, review: () => true, enrollDevice: ({ candidate, signal }) => usb.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }),
    releasePolicy: { review: () => releaseApproved, authorizeNow: () => true } });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(); assert.equal(candidate.availability, 'needs-enrollment');
    assert.deepEqual(await usb.describeCandidate(candidate), { serial: 'FAKE-SIMULATION', vendor: '0699', product: '039b', model: 'Possible DPO2004B; verified by read-only identification during acquisition' });
    await assert.rejects(connection.enroll({ source: candidate.id, instanceId: candidate.instanceId }), /denied/); assert.equal(openCount, 0);
    enrollmentApproved = true; const [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId }); assert.equal(choice.origin, 'physical'); assert.equal(openCount, 0);
    const settings = { sampleRate: 250000000, duration: .0004, timing: { interval: 4e-9, origin: -.0001 }, unitsPerFullScale: 2, rateMode: 'preserve' };
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings }); await connection.start(); await wait(connection);
    assert.equal(openCount, 1); assert.equal(closeCount, 1); assert.deepEqual(await connection.readSamples(), []);
    await assert.rejects(connection.releaseResult({ documentId: 'sample.wav', revision: 0 }), /denied/);
    await connection.disposeSession();
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings }); await connection.start(); await wait(connection);
    releaseApproved = true; await connection.releaseResult({ documentId: 'sample.wav', revision: 0 });
    const result = await connection.openResult(); assert.equal(result.frames, 100000); assert.equal(result.unit, 'V'); assert.equal(result.metadata.instrumentIdentity.serial, 'FAKE-SIMULATION'); assert.equal(result.metadata.calibration.xIncrement, 4e-9);
    let total = 0; for (let offset = 0; offset < result.frames; offset += 8192) { const count = Math.min(8192, result.frames - offset), chunk = await connection.readResult({ offset, frames: count }); assert.equal(chunk.channels[0].length, count); if (offset === 0) { assert.equal(chunk.channels[0][0], 0); assert.equal(chunk.channels[0][10], .25); } total += count; } assert.equal(total, 100000);
    await connection.disposeSession(); current = { ...endpoint, nodeInode: 99 };
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings }); await assert.rejects(connection.start(), /changed or disappeared/); assert.equal(openCount, 2);
    assert.equal((await connection.inventory()).find(item => item.id === choice.id).availability, 'unavailable');
  } finally { await connection.close(); await service.shutdown(); await usb.dispose(); }
});

test('incomplete and duplicate USB serial identities cannot be enrolled', async () => {
  let entries = [{ ...endpoint, serial: null }];
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => entries.map(item => item.name), inspect: async name => entries.find(item => item.name === name) });
  const usb = createLinuxNativeTekUsbTmc({ active: () => true, discovery });
  try {
    let [candidate] = await usb.refresh(); await assert.rejects(usb.describeCandidate(candidate), /incomplete/);
    entries = [endpoint, { ...endpoint, name: 'usbtmc1', node: '/dev/usbtmc1', nodeInode: 4, deviceNumber: 5, devicePath: '/sys/devices/fake2' }];
    [candidate] = await usb.refresh(); await assert.rejects(usb.describeCandidate(candidate), /ambiguous/);
  } finally { await usb.dispose(); }
});
