// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativeUsbAudio.test.mjs
// Test reviewed USB audio binding and revocation without opening physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { createNativePortAudioDiscovery } from './NativePortAudioDiscovery.mjs';
import { createLinuxNativeUsbAudio } from './LinuxNativeUsbAudio.mjs';

const policy = { vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', device: 0, groupId: 456 };
const endpoint = { node: '/dev/snd/pcmC2D0c', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, nodeOwnerUid: 0, controlNode: '/dev/snd/controlC2', controlDevice: 1, controlInode: 4, controlNumber: 5, controlOwnerUid: 0, controlGroupId: 456, controlMode: 0o660, controlAcl: 'restricted', usbPath: '/sys/devices/usb1/1-1', interfacePath: '/sys/devices/usb1/1-1/1-1:1.0', driver: 'snd-usb-audio', busNumber: 1, usbDeviceNumber: 4, descriptorSha256: 'a'.repeat(64), vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', cardIndex: 2, device: 0, groupId: 456, mode: 0o660, acl: 'restricted' };
const input = { index: 3, name: 'nv_usb_capture', host_api: 'ALSA', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function worker() {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); let closed = false;
  child.kill = () => { if (!closed) { closed = true; child.stdout.write('{"type":"error","message":"Capture cancelled"}\n'); child.stdout.end(); child.stderr.end(); setImmediate(() => child.emit('close', 1, null)); } return true; };
  setImmediate(() => child.stdout.write('{"type":"ready","rate":8000,"channels":1}\n')); return child;
}
function setup() {
  let physical = endpoint, devices = [input], allowed = true, starts = 0, monitorFactory;
  const gate = { usbAudioPolicy: policy, protectedUid: 111, ordinaryUid: 222, environment: {}, async assertCurrent() { if (!allowed) throw Error('Session invalid.'); } };
  const provider = createLinuxNativeUsbAudio({ gate, discovery: { async observe() { if (!physical) throw Error('Disconnected'); return physical; } }, intervalMs: 100,
    makePortAudio(options) { assert.equal(options.alsaConfig, '/etc/nodevision-instrumentation/usb-audio-alsa.conf'); monitorFactory = options.monitorFactory;
      return createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices }),
        spawnProcess: () => { starts++; return worker(); }, workerPath: '/fixture/worker.py', monitorFactory }); } });
  return { provider, physical: value => { physical = value; }, devices: value => { devices = value; }, deny: () => { allowed = false; }, get starts() { return starts; } };
}

test('trusted review binds exactly the configured ALSA endpoint and rejects backend changes', async () => {
  const f = setup();
  try {
    const [candidate] = await f.provider.refresh();
    assert.equal((await f.provider.describeCandidate(candidate)).serial, 'TEST-1');
    f.devices([{ ...input, host_api: 'other' }]);
    await assert.rejects(f.provider.resolveCandidate(candidate.id, candidate.instanceId)); assert.equal(f.starts, 0);
    f.devices([{ ...input, host_api: 'other' }]); await assert.rejects(f.provider.refresh(), /ALSA endpoint/);
    assert.deepEqual(f.provider.catalog.list(), []);
  } finally { f.provider.dispose(); }
});

test('disconnect and reconnect invalidate a live reviewed acquisition and require new enrollment', { timeout: 5000 }, async () => {
  const f = setup(); let reviews = 0;
  const service = createNativeAcquisitionService({ providers: [f.provider], authenticate: () => ({}), authorize: () => true,
    reviewEnrollment: () => { reviews++; return true; }, review: () => true,
    enrollDevice: ({ candidate, signal }) => f.provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }) });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(), [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings: { sampleRate: 8000, duration: 5 } });
    await connection.start();
    for (let i = 0; i < 100 && f.starts === 0; i++) await delay(10);
    assert.equal(f.starts, 1); f.physical({ ...endpoint, nodeInode: 99 });
    let state; for (let i = 0; i < 200; i++) { state = await connection.status(); if (state.state === 'faulted') break; await delay(10); }
    assert.equal(state.state, 'faulted'); f.physical(endpoint);
    await assert.rejects(connection.openResult());
    await connection.disposeSession(); await connection.unenroll();
    const [next] = await connection.discover(); await connection.enroll({ source: next.id, instanceId: next.instanceId }); assert.equal(reviews, 2);
  } finally { await connection.close(); await service.shutdown(); f.provider.dispose(); }
});

test('device replacement before enrollment and revoked session fail closed', async () => {
  const f = setup();
  try {
    const [candidate] = await f.provider.refresh(); f.physical({ ...endpoint, nodeInode: 99 });
    const handle = f.provider.enroll({ source: candidate.id, instanceId: candidate.instanceId }); await assert.rejects(handle.ready, /changed/); handle.dispose();
    f.physical(endpoint); f.deny(); await assert.rejects(f.provider.resolveCandidate(candidate.id, candidate.instanceId)); assert.equal(f.starts, 0);
  } finally { f.provider.dispose(); }
});

test('a refreshed observation cannot reuse an earlier trusted enrollment', async () => {
  const f = setup(); let handle;
  try {
    const [candidate] = await f.provider.refresh();
    handle = f.provider.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    const oldLease = await handle.ready;
    f.physical({ ...endpoint, nodeInode: 99 });
    await f.provider.refresh();
    assert.throws(() => oldLease.createProvider(), /stale/);
    assert.equal(f.starts, 0);
  } finally { handle?.dispose(); f.provider.dispose(); }
});

test('refresh invalidates a running acquisition even if the new device looks identical', { timeout: 5000 }, async () => {
  const f = setup();
  const service = createNativeAcquisitionService({ providers: [f.provider], authenticate: () => ({}), authorize: () => true,
    reviewEnrollment: () => true, review: () => true,
    enrollDevice: ({ candidate, signal }) => f.provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }) });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(), [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings: { sampleRate: 8000, duration: 5 } });
    await connection.start();
    for (let i = 0; i < 100 && f.starts === 0; i++) await delay(10);
    assert.equal(f.starts, 1);
    await f.provider.refresh();
    let state; for (let i = 0; i < 200; i++) { state = await connection.status(); if (state.state === 'faulted') break; await delay(10); }
    assert.equal(state.state, 'faulted');
    await assert.rejects(connection.openResult());
  } finally { await connection.close(); await service.shutdown(); f.provider.dispose(); }
});
