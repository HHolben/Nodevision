// Nodevision/ApplicationSystem/Instrumentation/native/LinuxProtectedNativeHost.test.mjs
// This module verifies protected host composition with synthetic devices and peer fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Duplex, PassThrough } from 'node:stream';
import { createLinuxProtectedNativeHost } from './LinuxProtectedNativeHost.mjs';
import { createNativeAcquisitionClient } from './NativeAcquisitionClient.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createLinuxUsbTmcDiscovery } from '../LinuxUsbTmcDiscovery.mjs';
import { createLinuxNativeTekUsbTmc } from './LinuxNativeTekUsbTmc.mjs';
import { createNativePortAudioDiscovery } from './NativePortAudioDiscovery.mjs';

const streams = () => { const a = new PassThrough(), b = new PassThrough(); return { client: Duplex.from({ readable: b, writable: a }), server: Duplex.from({ readable: a, writable: b }) }; };
test('installed host fails closed before physical microphone discovery without a trusted binding', async () => {
  const host = await createLinuxProtectedNativeHost({ gate: { environment: {}, async assertCurrent() {} },
    authenticatePeer: value => value, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => true, acquisition: async () => true, release: async () => true, dispose() {} }) });
  const pair = streams(); let client;
  try {
    await host.attach(pair.server, {}); client = createNativeAcquisitionClient(pair.client);
    assert.deepEqual(await client.inventory(), []);
    // The current framed protocol closes on operation errors; it does not yet
    // expose the provider's diagnostic to its caller.
    await assert.rejects(client.discover());
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});
test('disabled microphone discovery does not suppress a separate USB provider', async () => {
  let refreshed = false;
  const usbProvider = { catalog: { list: () => [] }, async refresh() { refreshed = true; },
    createProvider() {}, configure() {}, dispose() {} };
  const host = await createLinuxProtectedNativeHost({ gate: { environment: {}, async assertCurrent() {} }, usbProvider,
    authenticatePeer: value => value, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => false, acquisition: async () => false, release: async () => false, dispose() {} }) });
  const pair = streams(); let client;
  try {
    await host.attach(pair.server, {}); client = createNativeAcquisitionClient(pair.client);
    assert.deepEqual(await client.discover(), []); assert.equal(refreshed, true);
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});
test('protected host authenticates its supplied peer and requires separate acquisition and release reviews', { timeout: 10000 }, async () => {
  const peer = {}, principal = {}, decisions = []; let current = true, allowed = true;
  const gate = { environment: {}, async assertCurrent() { if (!current) throw Error('Protected desktop changed'); } };
  const provider = createSimulatedPortAudioRecordingProvider();
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? principal : null, authorizePeer: ({ principal: owner }) => allowed && owner === principal, authorizeReleaseNow: ({ principal: owner }) => allowed && owner === principal,
    reviewFactory: async () => ({ enrollment: async () => true, acquisition: async () => { decisions.push('acquisition'); return true; }, release: async ({ destination }) => { decisions.push(destination.documentId); return true; }, dispose() {} }) });
  const denied = streams(), pair = streams(); let client;
  denied.client.on('error', () => {}); denied.server.on('error', () => {});
  try {
    await assert.rejects(host.attach(denied.server, {}), /authentication/); denied.client.destroy(); denied.server.destroy();
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    const [choice] = await client.inventory(); await client.prepare(choice.id, choice.instanceId, [0], { sampleRate: 8000, duration: .016 }); await client.start();
    for (let i = 0; i < 200; i++) { const state = await client.status(); if (state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed') break; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.deepEqual(await client.samples(), []); await client.releaseResult({ documentId: 'Notebook/test.wav', revision: 0 });
    let release; for (let i = 0; i < 200; i++) { release = await client.releaseStatus(); if (release.state !== 'pending') break; await new Promise(resolve => setTimeout(resolve, 5)); }
    assert.equal(release.state, 'completed'); assert.deepEqual(decisions, ['acquisition', 'Notebook/test.wav']);
    const result = await client.openResult(); assert.equal(result.frames, 128); assert.equal((await client.readResult(0, 128)).channels[0].length, 128);
    current = false; await assert.rejects(client.readResult(0, 1));
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});

test('host displays protected USB identity and rejects replacement during enrollment review', async () => {
  const peer = {}, principal = {}, endpoint = { name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'SYNTHETIC', manufacturer: 'Tektronix', model: 'DPO2004B', interfaceNumber: '00', driver: 'usbtmc' };
  let current = endpoint, replace = true, identity, opened = 0;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => current });
  const usbProvider = createLinuxNativeTekUsbTmc({ active: () => true, discovery, makeOpener: () => async () => { opened++; throw Error('No device should be opened.'); } });
  const host = await createLinuxProtectedNativeHost({ gate: { environment: {}, async assertCurrent() {} }, provider: createSimulatedPortAudioRecordingProvider(), usbProvider,
    authenticatePeer: value => value === peer ? principal : null, authorizePeer: ({ principal: value }) => value === principal, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async request => { identity = request.identity; if (replace) current = { ...endpoint, nodeInode: 9 }; return true; }, acquisition: async () => true, release: async () => true, dispose() {} }) });
  const pair = streams(); let client;
  try {
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    const first = (await client.discover()).find(item => item.origin === 'physical'); await assert.rejects(client.enroll(first.id, first.instanceId));
    assert.equal(identity.serial, 'SYNTHETIC'); assert.equal(opened, 0);
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});

test('an active acquisition is cancelled when the protected session becomes inactive', { timeout: 8000 }, async () => {
  let active = true, started = false, cancelled = false; const peer = {}, choice = { id: 'synthetic', instanceId: '1', availability: 'available' };
  const provider = { catalog: { list: () => [choice] }, configure: settings => ({ ...settings, channels: 1, channelIds: ['input-1'] }), dispose() {},
    createProvider: () => ({ prepare: ({ onUpdate }) => ({ state: 'pending', description: { device: 'synthetic' },
      decide: () => ({ cleanupStatus: 'adapter-stop-completed', async start() { started = true; onUpdate({ state: 'active', frames: 0, cleanupStatus: 'adapter-stop-completed' }); }, async cancel() { cancelled = true; } }), revoke() {}, dispose() {} }) }) };
  const gate = { environment: {}, async assertCurrent() { if (!active) throw Error('Session inactive.'); } };
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? peer : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => false, acquisition: async () => true, release: async () => false, dispose() {} }) });
  const pair = streams(); let client;
  try {
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    await client.prepare(choice.id, choice.instanceId, [0], { sampleRate: 8000, duration: 1 }); await client.start();
    for (let i = 0; i < 100 && !started; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(started, true); active = false;
    for (let i = 0; i < 300 && !cancelled; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(cancelled, true); await assert.rejects(client.inventory());
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});

test('a login event during an authority check closes the host before attachment', async () => {
  let invalidate, checks = 0, stopped = false;
  const gate = { environment: {}, async watchSession(callback) { invalidate = callback; return () => { stopped = true; }; },
    async assertCurrent() { if (++checks === 3) invalidate(); } };
  const host = await createLinuxProtectedNativeHost({ gate, provider: createSimulatedPortAudioRecordingProvider(), authenticatePeer: value => value, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => false, acquisition: async () => false, release: async () => false, dispose() {} }) });
  const pair = streams();
  pair.client.on('error', () => {}); pair.server.on('error', () => {});
  try { await assert.rejects(host.attach(pair.server, {}), /unavailable/); }
  finally { pair.client.destroy(); pair.server.destroy(); await host.close(); }
  assert.equal(stopped, true);
});

test('a login event cancels an acquisition even if the session is active again', { timeout: 5000 }, async () => {
  let invalidate, started, cancelled; const peer = {}, choice = { id: 'synthetic', instanceId: '1', availability: 'available' };
  const wasStarted = new Promise(resolve => { started = resolve; }), wasCancelled = new Promise(resolve => { cancelled = resolve; });
  const gate = { environment: {}, async assertCurrent() {}, async watchSession(callback) { invalidate = callback; return () => {}; } };
  const provider = { catalog: { list: () => [choice] }, configure: settings => ({ ...settings, channels: 1, channelIds: ['input-1'] }), dispose() {},
    createProvider: () => ({ prepare: ({ onUpdate }) => ({ state: 'pending', description: { device: 'synthetic' },
      decide: () => ({ cleanupStatus: 'adapter-stop-completed', async start() { onUpdate({ state: 'active', frames: 0, cleanupStatus: 'adapter-stop-completed' }); started(); }, async cancel() { cancelled(); } }), revoke() {}, dispose() {} }) }) };
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? peer : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => false, acquisition: async () => true, release: async () => false, dispose() {} }) });
  const pair = streams(); pair.client.on('error', () => {}); pair.server.on('error', () => {}); let client;
  try {
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    await client.prepare(choice.id, choice.instanceId, [0], { sampleRate: 8000, duration: 1 }); await client.start(); await wasStarted;
    invalidate(); await wasCancelled; await assert.rejects(client.inventory());
  } finally { client?.close(); pair.server.destroy(); await host.close(); }
});

test('a login event aborts an outstanding release review and rejects late approval', { timeout: 5000 }, async () => {
  let invalidate, decide, notifyReview, notifyAbort;
  const reviewing = new Promise(resolve => { notifyReview = resolve; });
  const aborted = new Promise(resolve => { notifyAbort = resolve; });
  const gate = { environment: {}, async assertCurrent() {}, async watchSession(callback) { invalidate = callback; return () => {}; } };
  const peer = {};
  const host = await createLinuxProtectedNativeHost({ gate, provider: createSimulatedPortAudioRecordingProvider(),
    authenticatePeer: value => value === peer ? peer : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => false, acquisition: async () => true,
      release: ({ signal }) => new Promise(resolve => { decide = resolve; signal.addEventListener('abort', notifyAbort, { once: true }); notifyReview(); }), dispose() {} }) });
  const pair = streams(); pair.client.on('error', () => {}); pair.server.on('error', () => {}); let client;
  try {
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    const [choice] = await client.inventory(); await client.prepare(choice.id, choice.instanceId, [0], { sampleRate: 8000, duration: .016 }); await client.start();
    for (let i = 0; i < 200; i++) {
      const state = await client.status();
      if (state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed') break;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    await client.releaseResult({ documentId: 'Notebook/test.wav', revision: 0 }); await reviewing;
    invalidate(); await aborted; decide(true);
    await assert.rejects(client.openResult());
  } finally { decide?.(false); client?.close(); pair.server.destroy(); await host.close(); }
});

test('a login event aborts pending enrollment and a late approval cannot open a device', { timeout: 5000 }, async () => {
  let invalidate, decide, notifyReview, notifyAbort, launches = 0;
  const reviewing = new Promise(resolve => { notifyReview = resolve; }), aborted = new Promise(resolve => { notifyAbort = resolve; });
  const gate = { environment: {}, async assertCurrent() {}, async watchSession(callback) { invalidate = callback; return () => {}; } };
  const peer = {}, device = { index: 0, name: 'Fixture', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
  const provider = createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices: [device] }),
    spawnProcess: () => { launches++; throw Error('Unexpected worker launch'); }, workerPath: '/fixture/worker.py' });
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? peer : null,
    authorizePeer: () => true, authorizeReleaseNow: () => true, reviewFactory: async () => ({
      enrollment: ({ signal }) => new Promise(resolve => { decide = resolve; signal.addEventListener('abort', notifyAbort, { once: true }); notifyReview(); }),
      acquisition: async () => true, release: async () => true, dispose() {} }) });
  const pair = streams(); pair.client.on('error', () => {}); pair.server.on('error', () => {}); let client;
  try {
    await host.attach(pair.server, peer); client = createNativeAcquisitionClient(pair.client);
    const [candidate] = await client.discover();
    const rejected = assert.rejects(client.enroll(candidate.id, candidate.instanceId)); await reviewing;
    invalidate(); await aborted; decide(true); await rejected;
    assert.equal(launches, 0);
  } finally { decide?.(false); client?.close(); pair.server.destroy(); await host.close(); }
});
