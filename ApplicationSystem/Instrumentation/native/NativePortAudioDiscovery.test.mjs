// Nodevision/ApplicationSystem/Instrumentation/native/NativePortAudioDiscovery.test.mjs
// This module tests host-reviewed PortAudio enrollment without accessing physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { createNativePortAudioDiscovery } from './NativePortAudioDiscovery.mjs';
import { spawnSimulatedPortAudio } from '../../public/DeviceManagement/SimulatedPortAudioWorker.mjs';

const input = { index: 3, name: 'Synthetic input', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
const listing = devices => ({ backend: 'PortAudio / python-sounddevice', devices });
const wait = async connection => { for (let i = 0; i < 200; i++) { const state = await connection.status(); if (state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed') return; if (state.state === 'faulted') throw Error(state.reason); await new Promise(resolve => setTimeout(resolve, 5)); } throw Error('Acquisition timeout'); };

test('discovery, host-reviewed enrollment and one-use acquisition remain separate', async () => {
  let devices = [input], spawned = 0, approve = false, reviews = 0;
  const provider = createNativePortAudioDiscovery({ enumerate: async () => listing(devices), spawnProcess: (...args) => { spawned++; return spawnSimulatedPortAudio(...args); }, workerPath: '/fixture/portaudio-worker.py' });
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({ id: 'synthetic' }), authorize: () => true,
    reviewEnrollment: () => approve, review: () => { reviews++; return true; }, enrollDevice: ({ candidate, signal }) => provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }) });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(); assert.equal(candidate.availability, 'needs-enrollment'); assert.equal(spawned, 0);
    await assert.rejects(connection.prepare({ source: candidate.id, instanceId: candidate.instanceId, channels: [0], settings: { sampleRate: 8000, duration: .016 } }));
    await assert.rejects(connection.enroll({ source: candidate.id, instanceId: candidate.instanceId }), /denied/); assert.equal(spawned, 0);
    approve = true; const [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId }); assert.equal(choice.availability, 'available'); assert.equal(spawned, 0);
    const description = await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0, 1], settings: { sampleRate: 8000, duration: .016 } });
    assert.equal(description.lifetime, 'once'); assert.equal(spawned, 0); await connection.start(); await wait(connection);
    assert.equal(reviews, 1); assert.equal(spawned, 1); const result = await connection.openResult(); assert.equal(result.frames, 128); assert.equal(result.unit, 'normalized');
    const chunk = await connection.readResult({ offset: 0, frames: 128 }); assert.equal(chunk.channels.length, 2); await connection.disposeSession(); await connection.unenroll();
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('changed, disconnected or malformed observations cannot retain an enrollment', async () => {
  let devices = [input]; const provider = createNativePortAudioDiscovery({ enumerate: async () => listing(devices), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/portaudio-worker.py' });
  try {
    const [candidate] = await provider.refresh(); devices = [{ ...input, name: 'Replacement' }];
    const stale = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId }); await assert.rejects(stale.ready, /changed/); stale.dispose();
    devices = [input]; const [fresh] = await provider.refresh(), handle = provider.enroll({ source: fresh.id, instanceId: fresh.instanceId });
    const lease = await handle.ready; assert.equal(lease.catalog.list()[0].availability, 'available');
    devices = []; await provider.refresh(); assert.equal(lease.catalog.list()[0].availability, 'unavailable');
    devices = [input, input]; await assert.rejects(provider.refresh(), /Duplicate/); assert.deepEqual(lease.catalog.list(), []); handle.dispose();
  } finally { provider.dispose(); }
});

test('ambiguous inputs and changed capabilities require a fresh review', async () => {
  let devices = [input];
  const provider = createNativePortAudioDiscovery({ enumerate: async () => listing(devices), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/portaudio-worker.py' });
  try {
    let [candidate] = await provider.refresh();
    devices = [input, { ...input, index: 7 }];
    let handle = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await assert.rejects(handle.ready, /ambiguous/); handle.dispose();
    devices = [input]; [candidate] = await provider.refresh();
    devices = [{ ...input, default_sample_rate: 44100 }];
    handle = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await assert.rejects(handle.ready, /changed/); handle.dispose();
    devices = [input]; [candidate] = await provider.refresh();
    handle = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    const lease = await handle.ready;
    devices = [input, { ...input, index: 7 }]; await provider.refresh();
    assert.equal(lease.catalog.list()[0].availability, 'unavailable');
    devices = [input]; await provider.refresh();
    assert.equal(lease.catalog.list()[0].availability, 'unavailable');
    handle.dispose();
  } finally { provider.dispose(); }
});

test('reordering or a capability change invalidates an existing lease', async () => {
  for (const changed of [[{ ...input, index: 9 }], [{ ...input, max_output_channels: 1 }], [{ ...input, default_sample_rate: 44100 }]]) {
    let devices = [input];
    const provider = createNativePortAudioDiscovery({ enumerate: async () => listing(devices), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/portaudio-worker.py' });
    try {
      const [candidate] = await provider.refresh();
      const handle = provider.enroll({ source: candidate.id, instanceId: candidate.instanceId });
      const lease = await handle.ready; devices = changed; await provider.refresh();
      assert.equal(lease.catalog.list()[0].availability, 'unavailable');
      handle.dispose();
    } finally { provider.dispose(); }
  }
});

test('a microphone removed during trusted review is rejected before opening a worker', async () => {
  let devices = [input], spawned = 0;
  const provider = createNativePortAudioDiscovery({ enumerate: async () => listing(devices), spawnProcess: (...args) => { spawned++; return spawnSimulatedPortAudio(...args); }, workerPath: '/fixture/portaudio-worker.py' });
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true,
    reviewEnrollment: () => true, review: () => { devices = []; return true; }, enrollDevice: ({ candidate, signal }) => provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }) });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(); const [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings: { sampleRate: 8000, duration: .016 } });
    await assert.rejects(connection.start(), /changed or disappeared/); assert.equal(spawned, 0);
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('host authorization revoked during endpoint verification prevents opening a worker', async () => {
  let calls = 0, release, allowed = true, spawned = 0;
  const provider = createNativePortAudioDiscovery({ enumerate: () => ++calls === 3 ? new Promise(resolve => { release = () => resolve(listing([input])); }) : Promise.resolve(listing([input])),
    spawnProcess: (...args) => { spawned++; return spawnSimulatedPortAudio(...args); }, workerPath: '/fixture/portaudio-worker.py' });
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => allowed,
    reviewEnrollment: () => true, review: () => true, enrollDevice: ({ candidate, signal }) => provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }) });
  const connection = await service.connect({});
  try {
    const [candidate] = await connection.discover(); const [choice] = await connection.enroll({ source: candidate.id, instanceId: candidate.instanceId });
    await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings: { sampleRate: 8000, duration: .016 } });
    const start = connection.start(); while (!release) await new Promise(resolve => setTimeout(resolve, 0));
    allowed = false; release(); await assert.rejects(start, /denied/); assert.equal(spawned, 0);
  } finally { release?.(); await connection.close(); await service.shutdown(); provider.dispose(); }
});
