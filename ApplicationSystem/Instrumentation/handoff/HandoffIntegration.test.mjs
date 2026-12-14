// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffIntegration.test.mjs
// This module exercises the production handoff components with synthetic devices and identity fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { Duplex, PassThrough } from 'node:stream';
import { createHandoffQueue } from './HandoffQueue.mjs';
import { registerWorkspaceHandoffRoutes } from './WorkspaceHandoff.mjs';
import { startProtectedHandoffCompanion } from './ProtectedHandoffCompanion.mjs';
import { createLinuxProtectedNativeHost } from '../native/LinuxProtectedNativeHost.mjs';
import { createNativePortAudioDiscovery } from '../native/NativePortAudioDiscovery.mjs';
import { createNativeAcquisitionClient } from '../native/NativeAcquisitionClient.mjs';
import { spawnSimulatedPortAudio } from '../../public/DeviceManagement/SimulatedPortAudioWorker.mjs';
import { createHandoffRecordingCatalog } from '../../public/DeviceManagement/HandoffRecordingCatalog.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createReviewedRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const streams = () => { const a = new PassThrough(), b = new PassThrough(); return { client: Duplex.from({ readable: b, writable: a }), server: Duplex.from({ readable: a, writable: b }) }; };
const until = async condition => { for (let i = 0; i < 200; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('Handoff timed out.'); };

test('workspace proposal reaches protected review and released data becomes one undoable WAV edit', { timeout: 12000 }, async () => {
  const queue = createHandoffQueue(), app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = {}; next(); }); registerWorkspaceHandoffRoutes(app, { queue });
  const server = await new Promise((resolve, reject) => { const value = app.listen(0, '127.0.0.1', () => resolve(value)); value.once('error', reject); });
  const previousFetch = globalThis.fetch, origin = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = (path, options) => previousFetch(new URL(path, origin), options);
  const gate = { ordinaryUid: process.getuid() + 1, environment: {}, async assertCurrent() {} }, peer = {}, principal = {}, decisions = [];
  const input = { index: 3, name: 'Synthetic input', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 8000 };
  const provider = createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices: [input] }), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/worker.py' });
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? principal : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => { decisions.push('enrollment'); return true; }, acquisition: async () => { decisions.push('acquisition'); return true; }, release: async ({ destination }) => { decisions.push(`release:${destination.documentId}:${destination.revision}`); return true; }, dispose() {} }) });
  const owner = {};
  const connect = async () => { queue.connect(owner); return { request: async (operation, args = {}) => {
    const operations = { poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id, args.stage), begin: () => queue.begin(owner, args.id, args.header), chunk: () => queue.chunk(owner, args.id, args.offset, args.channels), finish: () => queue.finish(owner, args.id, args.sha256) };
    return operations[operation](); }, close: () => queue.disconnect(owner) }; };
  const companion = await startProtectedHandoffCompanion({ gate, connect, makeReview: async () => ({ proposal: async () => { decisions.push('proposal'); return true; }, selectInput: async () => true, dispose() {} }),
    makeNative: () => ({ async connect() { const pair = streams(); await host.attach(pair.server, peer); return createNativeAcquisitionClient(pair.client); }, close() {} }) });
  const catalog = createHandoffRecordingCatalog(), document = createWavRecordingDocument({ id: 'Notebook/a.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let controller;
  try {
    await until(() => queue.available());
    assert.equal((await previousFetch(`${origin}/api/instrumentation/handoff/status`, { headers: { Origin: 'https://untrusted.example' } })).status, 403);
    const wrongHost = await new Promise((resolve, reject) => { http.get(`${origin}/api/instrumentation/handoff/status`, { headers: { Host: 'untrusted.example' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject); });
    assert.equal(wrongHost, 403);
    assert.equal((await previousFetch(`${origin}/api/instrumentation/handoff/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'start' }) })).status, 409);
    await catalog.refresh(); const [device] = catalog.catalog.list(), profile = catalog.resolve(device.id, device.instanceId);
    const selected = { source: device.id, instanceId: device.instanceId, channels: [0] };
    const settings = profile.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0 }, selected);
    controller = createReviewedRecordingController(document, { provider: profile.createProvider(selected, document) });
    controller.prepare(settings); await controller.approve(); await until(() => controller.state === 'review');
    assert.deepEqual(decisions, ['proposal', 'enrollment', 'acquisition', 'release:Notebook/a.wav:0']);
    controller.preview(); controller.apply(); assert.equal(document.format.frames, 128); assert.equal(document.undo(), true); assert.equal(document.format.frames, 0); assert.equal(document.redo(), true); assert.equal(document.format.frames, 128);
  } finally { controller?.dispose(); document.dispose(); catalog.dispose(); await companion.close(); await host.close(); globalThis.fetch = previousFetch; await new Promise(resolve => server.close(resolve)); }
});
