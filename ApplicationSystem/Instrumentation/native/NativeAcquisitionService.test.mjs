// Nodevision/ApplicationSystem/Instrumentation/native/NativeAcquisitionService.test.mjs
// This module verifies authorization and lifecycle behavior of the native acquisition service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createSimulatedTekRecordingProvider } from '../../public/DeviceManagement/SimulatedTekRecordingProvider.mjs';
import { createSimulatedRigolRecordingProvider } from '../../public/DeviceManagement/SimulatedRigolRecordingProvider.mjs';

const waitFor = async (fn) => { for (let i = 0; i < 200; i++) { const value = await fn(); if (['completed', 'faulted'].includes(value.state) && value.cleanupStatus !== 'pending') return value; await new Promise(resolve => setTimeout(resolve, 5)); } throw Error('Timed out waiting for acquisition.'); };

test('trusted service runs the actual PortAudio and Tek adapters with synthetic workers', async () => {
  const mic = createSimulatedPortAudioRecordingProvider(), tek = createSimulatedTekRecordingProvider();
  const peer = {}, decisions = [];
  const service = createNativeAcquisitionService({ providers: [mic, tek], authenticate: p => p === peer ? { id: 'editor' } : null,
    authorize: ({ principal }) => principal.id === 'editor', review: ({ description }) => { decisions.push(description); return true; } });
  const connection = await service.connect(peer);
  try {
    const devices = await connection.inventory(); assert.equal(devices.length, 2);
    for (const choice of devices) {
      const isMic = choice.name.includes('PortAudio'), settings = { sampleRate: 8000, duration: .016, unitsPerFullScale: 2, rateMode: 'preserve' };
      const description = await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: isMic ? [0, 1] : [0], settings });
      assert.equal(description.lifetime, 'once'); await connection.start();
      const state = await waitFor(() => connection.status()); assert.equal(state.state, 'completed', state.reason);
      const batches = await connection.readSamples(); assert.ok(batches.length > 0);
      const { result, metadata } = await connection.takeResult(); assert.equal(result.frames, 128); assert.ok(metadata); assert.notEqual(result.channels[0][20], 0);
      await assert.rejects(connection.takeResult()); await connection.disposeSession();
    }
    assert.equal(decisions.length, 2);
  } finally { await connection.close(); await service.shutdown(); mic.dispose(); tek.dispose(); }
});

test('inventory, review, revocation and ownership are independently enforced', async () => {
  const mic = createSimulatedPortAudioRecordingProvider(); let allowed = true, resolveReview;
  const peer = {}, service = createNativeAcquisitionService({ providers: [mic], authenticate: p => p === peer ? {} : null,
    authorize: () => allowed, review: () => new Promise(resolve => { resolveReview = resolve; }) });
  try {
    await assert.rejects(service.connect({})); const first = await service.connect(peer), second = await service.connect(peer);
    const [choice] = await first.inventory();
    await first.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    await assert.rejects(second.status());
    const start = first.start(); while (!resolveReview) await new Promise(resolve => setTimeout(resolve, 0));
    await first.disposeSession(); resolveReview(true); await assert.rejects(start, /cancelled/);
    allowed = false; await assert.rejects(first.inventory(), /denied/); await first.close(); await second.close();
  } finally { await service.shutdown(); mic.dispose(); }
});

test('undrained sample overflow revokes acquisition and cannot produce a result', async () => {
  const mic = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [mic], authenticate: () => ({}), authorize: () => true, review: () => true, maxQueuedValues: 1 });
  const connection = await service.connect({});
  try {
    const [choice] = await connection.inventory();
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    await connection.start(); const status = await waitFor(() => connection.status());
    assert.match(status.reason, /queue exceeded/); await assert.rejects(connection.readSamples()); await assert.rejects(connection.takeResult());
  } finally { await connection.close(); await service.shutdown(); mic.dispose(); }
});

test('the same service resolves both simulated Rigol models and returns calibrated channels', async () => {
  const rigol = createSimulatedRigolRecordingProvider(), service = createNativeAcquisitionService({ providers: [rigol], authenticate: () => ({}), authorize: () => true, review: () => true });
  const connection = await service.connect({});
  try {
    const devices = await connection.inventory(); assert.equal(devices.length, 2);
    for (const choice of devices) {
      await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [3], settings: { sampleRate: 8000, duration: .016 } });
      await connection.start(); const status = await waitFor(() => connection.status()); assert.equal(status.state, 'completed', status.reason);
      const header = await connection.openResult(); assert.equal(header.frames, 128); assert.equal(header.unit, 'V'); assert.match(header.metadata.instrumentIdentity.model, /^DHO8[01]4$/);
      const data = await connection.readResult({ offset: 0, frames: 128 }); assert.equal(data.channels[0].length, 128); assert.ok(data.channels[0].some(value => value !== 0));
      await assert.rejects(connection.readResult({ offset: 0, frames: 8193 })); await connection.disposeSession();
    }
  } finally { await connection.close(); await service.shutdown(); rigol.dispose(); }
});

test('unconfirmed cleanup blocks new acquisitions across connections', async () => {
  const choice = { id: 'device', instanceId: 'instance', availability: 'available' }; let cancelled = 0;
  const session = { state: 'starting', cleanupStatus: 'timed-out', authorizationCurrent: true, start: () => new Promise(() => {}), cancel: async () => { cancelled++; } };
  const provider = { catalog: { list: () => [choice] }, configure: settings => ({ ...settings, channels: 1 }),
    createProvider: () => ({ prepare: () => ({ state: 'pending', description: { lifetime: 'once' }, decide: () => session, revoke() {}, dispose() {} }) }) };
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  try {
    const first = await service.connect({}), second = await service.connect({});
    const request = { source: 'device', instanceId: 'instance', channels: [0], settings: { sampleRate: 8000, duration: .01 } };
    await first.prepare(request); await first.start(); await assert.rejects(first.cancel(), /cleanup is unconfirmed/); assert.equal(cancelled, 1);
    await assert.rejects(second.prepare(request), /unconfirmed cleanup/); await first.close(); await second.close();
  } finally { await service.shutdown(); }
});

test('result application requires its own current policy decision', async () => {
  let allowApply = true; const mic = createSimulatedPortAudioRecordingProvider();
  const service = createNativeAcquisitionService({ providers: [mic], authenticate: () => ({}), authorize: ({ operation }) => operation !== 'apply' || allowApply, review: () => true });
  const connection = await service.connect({});
  try {
    const [choice] = await connection.inventory(); await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    await connection.start(); await waitFor(() => connection.status()); await connection.openResult(); assert.equal(await connection.verifyResult(), true);
    allowApply = false; await assert.rejects(connection.verifyResult(), /denied/);
  } finally { await connection.close(); await service.shutdown(); mic.dispose(); }
});

test('cleanup is bounded and blocks other sessions while it is pending', async () => {
  const choice = { id: 'device', instanceId: 'instance', availability: 'available' };
  const session = { state: 'active', cleanupStatus: 'pending', authorizationCurrent: true, async start() {}, cancel: () => new Promise(() => {}) };
  const provider = { catalog: { list: () => [choice] }, configure: settings => ({ ...settings, channels: 1 }), createProvider: () => ({ prepare: () => ({ state: 'pending', description: {}, decide: () => session, revoke() {}, dispose() {} }) }) };
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true, cleanupTimeoutMs: 30 });
  const first = await service.connect({}), second = await service.connect({});
  const request = { source: 'device', instanceId: 'instance', channels: [0], settings: { sampleRate: 8000, duration: .01 } };
  try {
    await first.prepare(request); await first.start(); const cancellation = first.cancel();
    await assert.rejects(second.prepare(request), /unconfirmed cleanup/);
    await assert.rejects(cancellation, /timed out/); await assert.rejects(second.prepare(request), /unconfirmed cleanup/);
  } finally { await first.close(); await second.close(); await service.shutdown(); }
});
