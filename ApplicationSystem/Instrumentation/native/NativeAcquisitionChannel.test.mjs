// Nodevision/ApplicationSystem/Instrumentation/native/NativeAcquisitionChannel.test.mjs
// This module verifies framed native acquisition with disposable synthetic providers.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { attachNativeAcquisitionChannel } from './NativeAcquisitionChannel.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createUsbTmcDiscoveryProvider } from './UsbTmcDiscoveryProvider.mjs';
import { createNativeAcquisitionClient } from './NativeAcquisitionClient.mjs';
import { createNativeUsbRecordingDiscovery } from '../../public/DeviceManagement/NativeUsbRecordingDiscovery.mjs';
import { createSimulatedTekRecordingProvider } from '../../public/DeviceManagement/SimulatedTekRecordingProvider.mjs';

test('framed local transport delivers reviewed synthetic PCM in bounded ranges', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-test-')), path = join(directory, 'ipc.sock'), provider = createSimulatedPortAudioRecordingProvider();
  const usb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { return [{ id: 'a'.repeat(48), vendor: '0699', product: '039b' }]; }, dispose() {} } });
  const peer = {}, service = createNativeAcquisitionService({ providers: [provider, usb], authenticate: value => value === peer ? {} : null, authorize: () => true, review: () => true });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, peer).catch(() => socket.destroy()); });
  let socket;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    let sequence = 0, buffer = Buffer.alloc(0), pending;
    socket.on('data', chunk => { buffer = Buffer.concat([buffer, chunk]); if (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32BE()) { const end = 4 + buffer.readUInt32BE(); const value = JSON.parse(buffer.subarray(4, end)); buffer = buffer.subarray(end); pending(value); } });
    const request = (operation, args = {}) => new Promise(resolve => { pending = resolve; const data = Buffer.from(JSON.stringify({ sequence: ++sequence, operation, args })), header = Buffer.alloc(4); header.writeUInt32BE(data.length); socket.write(Buffer.concat([header, data])); });
    const [choice] = (await request('inventory')).result;
    const discovered = (await request('discover')).result.find(item => item.origin === 'physical'); assert.equal(discovered.availability, 'needs-enrollment');
    assert.equal((await request('prepare', { source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } })).ok, true);
    assert.equal((await request('start')).ok, true);
    let status; for (let i = 0; i < 200; i++) { status = (await request('status')).result; if (status.state === 'completed' && status.cleanupStatus === 'adapter-stop-completed') break; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.equal(status.state, 'completed'); const samples = (await request('samples')).result; assert.ok(samples.length);
    const result = (await request('open-result')).result; assert.equal(result.frames, 128); assert.equal(result.metadata.acquisition.origin, 'simulated');
    const chunk = (await request('read-result', { offset: 0, frames: 128 })).result; assert.equal(chunk.channels.length, 2); assert.equal(chunk.channels[0].length, 128); assert.notEqual(chunk.channels[0][20], 0);
    assert.equal((await request('verify-result')).result, true);
    assert.equal((await request('dispose')).ok, true);
    // A replayed sequence terminates the connection instead of reusing authority.
    const replay = Buffer.from(JSON.stringify({ sequence, operation: 'inventory', args: {} })), header = Buffer.alloc(4); header.writeUInt32BE(replay.length);
    const closed = new Promise(resolve => socket.once('close', resolve)); socket.write(Buffer.concat([header, replay])); await closed;
  } finally { socket?.destroy(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); usb.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('framed client discovers and enrolls one fake USB instrument through trusted host review', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-enroll-')), path = join(directory, 'ipc.sock');
  let approved = 0, disposed = 0;
  const usb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { return [{ id: 'a'.repeat(48), vendor: '0699', product: '039b' }]; }, async resolve() { return {}; }, dispose() {} } });
  const service = createNativeAcquisitionService({ providers: [usb], authenticate: peer => peer?.authenticated ? { id: 'test-peer' } : null, authorize: () => true, review: () => true,
    reviewEnrollment: ({ principal }) => { assert.equal(principal.id, 'test-peer'); approved++; return true; },
    enrollDevice: () => { const device = createSimulatedTekRecordingProvider(); return { ready: Promise.resolve(device), dispose() { disposed++; device.dispose(); } }; } });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, { authenticated: true }).catch(() => socket.destroy()); }); let socket, client, projection;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    client = createNativeAcquisitionClient(socket); projection = createNativeUsbRecordingDiscovery({ client });
    const [choice] = await projection.refresh(); assert.equal(approved, 0); assert.equal(choice.availability, 'needs-enrollment');
    assert.equal(await projection.enroll(choice.id, choice.instanceId), 1); assert.equal(approved, 1);
    const [tek] = (await client.inventory()).filter(item => item.origin === 'simulated'); assert.ok(tek);
    const description = await client.prepare(tek.id, tek.instanceId, [0], { sampleRate: 250000000, duration: .0004, unitsPerFullScale: 2, rateMode: 'preserve' });
    assert.equal(description.maxFrames, 100000); assert.equal(description.channels[0], 'ch1'); await client.start();
    let status; for (let i = 0; i < 200; i++) { status = await client.status(); if (status.state === 'completed' && status.cleanupStatus === 'adapter-stop-completed') break; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.equal(status.state, 'completed'); assert.equal(status.cleanupStatus, 'adapter-stop-completed');
    const result = await client.openResult(); assert.equal(result.frames, 100000); assert.equal(result.timing.interval, 4e-9); assert.equal(result.metadata.calibration.yMultiplier, .01);
    let total = 0; for (let offset = 0; offset < result.frames; offset += 8192) { const count = Math.min(8192, result.frames - offset), chunk = await client.readResult(offset, count); assert.equal(chunk.offset, offset); assert.equal(chunk.channels[0].length, count); if (!offset) { assert.equal(chunk.channels[0][0], 0); assert.equal(chunk.channels[0][62], 1); } total += count; }
    assert.equal(total, 100000); assert.equal(await client.verifyResult(), true); await client.disposeSession();
    await client.unenroll(); assert.equal(disposed, 1);
  } finally { projection?.dispose(); client?.close(); socket?.destroy(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); usb.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('the client can cancel while the trusted review is waiting', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-cancel-')), path = join(directory, 'ipc.sock'), provider = createSimulatedPortAudioRecordingProvider();
  let finishReview, reviewing;
  const started = new Promise(resolve => { reviewing = resolve; });
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true,
    review: () => { reviewing(); return new Promise(resolve => { finishReview = resolve; }); } });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); }); let socket;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    let sequence = 0, buffer = Buffer.alloc(0), pending;
    socket.on('data', chunk => { buffer = Buffer.concat([buffer, chunk]); if (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32BE()) { const end = 4 + buffer.readUInt32BE(); const value = JSON.parse(buffer.subarray(4, end)); buffer = buffer.subarray(end); pending(value); } });
    const request = (operation, args = {}) => new Promise(resolve => { pending = resolve; const data = Buffer.from(JSON.stringify({ sequence: ++sequence, operation, args })), header = Buffer.alloc(4); header.writeUInt32BE(data.length); socket.write(Buffer.concat([header, data])); });
    const [choice] = (await request('inventory')).result;
    await request('prepare', { source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    assert.equal((await request('start')).ok, true); await started; assert.equal((await request('cancel')).ok, true); finishReview(true);
    const prepared = await request('prepare', { source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } }); assert.equal(prepared.ok, true);
    await request('dispose');
  } finally { finishReview?.(false); socket?.destroy(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); await rm(directory, { recursive: true, force: true }); }
});
