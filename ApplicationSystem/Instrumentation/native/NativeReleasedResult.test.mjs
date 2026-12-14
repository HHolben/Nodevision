// Nodevision/ApplicationSystem/Instrumentation/native/NativeReleasedResult.test.mjs
// This module verifies the protected acquisition-result release boundary with synthetic input.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';

const target = Object.freeze({ documentId: 'Notebook/audio.wav', revision: 2 });
async function ready(connection) {
  const [choice] = await connection.inventory();
  await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: [0], settings: { sampleRate: 8000, duration: .016 } }); await connection.start();
  for (let i = 0; i < 200; i++) { const status = await connection.status(); if (status.state === 'completed' && status.cleanupStatus === 'adapter-stop-completed') return; await new Promise(resolve => setTimeout(resolve, 5)); }
  throw Error('Synthetic acquisition did not finish.');
}
function setup({ review = () => true, authorizeNow = () => true, authorize = () => true } = {}) {
  const provider = createSimulatedPortAudioRecordingProvider();
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({ id: 'trusted-fixture' }), authorize, review: () => true, releasePolicy: { review, authorizeNow } });
  return { provider, service };
}

test('protected samples are disclosed only after a document-bound release', async () => {
  let devicePermission = true, reviewed;
  const { provider, service } = setup({ authorize: ({ operation }) => devicePermission || operation === 'released-result',
    review: ({ destination, description }) => { reviewed = { destination, description }; return true; }, authorizeNow: () => devicePermission });
  const connection = await service.connect({});
  try {
    await ready(connection); assert.deepEqual(await connection.readSamples(), []); await assert.rejects(connection.takeResult(), /explicit release/); await assert.rejects(connection.openResult(), /unavailable/);
    assert.equal(await connection.releaseResult(target), true); assert.deepEqual(reviewed.destination, target); assert.equal(reviewed.description.lifetime, 'once');
    devicePermission = false;
    const header = await connection.openResult(); assert.deepEqual(header.destination, target); assert.equal(header.frames, 128);
    const chunk = await connection.readResult({ offset: 0, frames: 128 }); assert.equal(chunk.channels[0].length, 128); assert.notEqual(chunk.channels[0][20], 0);
    await assert.rejects(connection.openResult()); await assert.rejects(connection.releaseResult(target));
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('revocation while release review is pending denies disclosure', async () => {
  let decide, allowed = true;
  const { provider, service } = setup({ review: () => new Promise(resolve => { decide = resolve; }), authorizeNow: () => allowed });
  const connection = await service.connect({});
  try {
    await ready(connection); const release = connection.releaseResult(target); while (!decide) await new Promise(resolve => setTimeout(resolve, 0));
    allowed = false; decide(true); await assert.rejects(release, /authorization/); await assert.rejects(connection.openResult());
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('cancellation interrupts release review and cannot revive the discarded result', async () => {
  let decide;
  const { provider, service } = setup({ review: () => new Promise(resolve => { decide = resolve; }) }); const connection = await service.connect({});
  try {
    await ready(connection); const release = connection.releaseResult(target); const rejected = assert.rejects(release, /cancelled/);
    while (!decide) await new Promise(resolve => setTimeout(resolve, 0)); await connection.cancel(); decide(true); await rejected;
    await assert.rejects(connection.openResult());
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});

test('invalid destination and asynchronous final authority cannot release data', async () => {
  const { provider, service } = setup({ authorizeNow: async () => true }); const connection = await service.connect({});
  try {
    await ready(connection); await assert.rejects(connection.releaseResult({ ...target, extra: true }), /Invalid/);
    await assert.rejects(connection.releaseResult({ documentId: target.documentId, revision: -1 }), /Invalid/);
    await assert.rejects(connection.releaseResult(target), /authorization/); await assert.rejects(connection.openResult());
  } finally { await connection.close(); await service.shutdown(); provider.dispose(); }
});
