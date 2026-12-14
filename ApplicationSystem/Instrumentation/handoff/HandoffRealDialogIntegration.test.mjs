// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffRealDialogIntegration.test.mjs
// This module composes real Zenity dialogs with the synthetic handoff integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { Duplex, PassThrough } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLinuxTrustedReview } from '../deployment/LinuxTrustedReview.mjs';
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
const until = async condition => { for (let i = 0; i < 1000; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('Handoff timed out.'); };

test('real Zenity approvals permit the synthetic handoff to reach a WAV edit', { timeout: 45000, skip: !process.env.NV_TEST_ZENITY }, async () => {
  const executable = process.env.NV_TEST_ZENITY, sha256 = createHash('sha256').update(await readFile(executable)).digest('hex');
  const makeReview = ({ gate }) => createLinuxTrustedReview({ gate, inspect: async () => ({ path: executable, sha256 }) });
  let stopAutomation = false;
  const automation = (async () => {
    for (const title of ['Nodevision recording proposal', 'Nodevision input selection', 'Nodevision device enrollment', 'Nodevision acquisition approval', 'Nodevision recording release']) {
      let id;
      for (let i = 0; i < 200 && !stopAutomation && !id; i++) {
        try { id = execFileSync('/usr/bin/xdotool', ['search', '--onlyvisible', '--name', `^${title}$`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').at(-1); } catch {}
        if (!id) await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (!id) throw Error(`Dialog not found: ${title}`);
      execFileSync('/usr/bin/xdotool', ['windowfocus', '--sync', id, 'key', 'Return'], { stdio: 'ignore', timeout: 3000 });
    }
  })();
  const queue = createHandoffQueue(), app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = {}; next(); }); registerWorkspaceHandoffRoutes(app, { queue });
  const server = await new Promise((resolve, reject) => { const value = app.listen(0, '127.0.0.1', () => resolve(value)); value.once('error', reject); });
  const previousFetch = globalThis.fetch, origin = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = (path, options) => previousFetch(new URL(path, origin), options);
  const gate = { ordinaryUid: process.getuid() + 1, environment: { PATH: '/usr/bin:/bin', LANG: 'C', DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY }, async assertCurrent() {} }, peer = {}, principal = {};
  const input = { index: 3, name: 'Synthetic input', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
  const provider = createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices: [input] }), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/worker.py' });
  const host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? principal : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: makeReview });
  const owner = {};
  const connect = async () => { queue.connect(owner); return { request: async (operation, args = {}) => {
    const operations = { poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id, args.stage), begin: () => queue.begin(owner, args.id, args.header), chunk: () => queue.chunk(owner, args.id, args.offset, args.channels), finish: () => queue.finish(owner, args.id, args.sha256) };
    return operations[operation](); }, close: () => queue.disconnect(owner) }; };
  const companion = await startProtectedHandoffCompanion({ gate, connect, makeReview,
    makeNative: () => ({ async connect() { const pair = streams(); await host.attach(pair.server, peer); return createNativeAcquisitionClient(pair.client); }, close() {} }) });
  const catalog = createHandoffRecordingCatalog(), document = createWavRecordingDocument({ id: 'Notebook/a.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  let controller;
  try {
    await until(() => queue.available());
    assert.equal((await previousFetch(`${origin}/api/instrumentation/handoff/status`, { headers: { Origin: 'https://untrusted.example' } })).status, 403);
    const wrongHost = await new Promise((resolve, reject) => { http.get(`${origin}/api/instrumentation/handoff/status`, { headers: { Host: 'untrusted.example' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject); });
    assert.equal(wrongHost, 403);
    assert.equal((await previousFetch(`${origin}/api/instrumentation/handoff/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'start' }) })).status, 409);
    await catalog.refresh(); const [device] = catalog.catalog.list(), profile = catalog.resolve(device.id, device.instanceId);
    const selected = { source: device.id, instanceId: device.instanceId, channels: [0, 1] };
    const settings = profile.configure({ sampleRate: 48000, duration: 5, destination: 0, mode: 'append', startFrame: 0 }, selected);
    controller = createReviewedRecordingController(document, { provider: profile.createProvider(selected, document) });
    controller.prepare(settings); await controller.approve(); await until(() => controller.state === 'review');
    await automation;
    controller.preview(); controller.apply(); assert.equal(document.format.frames, 240000); assert.equal(document.undo(), true); assert.equal(document.format.frames, 0); assert.equal(document.redo(), true); assert.equal(document.format.frames, 240000);
    const directory = await mkdtemp(join(tmpdir(), 'nv-real-dialog-wav-')), path = join(directory, 'recording.wav');
    try {
      await document.save(async ({ bytes }) => { await writeFile(path, Buffer.from(bytes)); return { diskRevision: 'saved' }; });
      const saved = await readFile(path), reopened = createWavRecordingDocument({ id: document.id, bytes: Uint8Array.from(saved).buffer, diskRevision: 'saved' });
      try { assert.deepEqual(reopened.format, { sampleRate: 48000, channels: 2, frames: 240000 }); } finally { reopened.dispose(); }
      const check = `import math, struct, sys, wave
with wave.open(sys.argv[1], 'rb') as w:
 assert (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) == (2, 2, 48000, 240000)
 data = w.readframes(240000)
for i, (left, right) in enumerate(struct.iter_unpack('<hh', data)):
 assert left == math.floor(8192 * math.sin(2 * math.pi * 100 * i / 48000) + 0.5)
 assert right == math.floor(8192 * math.sin(2 * math.pi * 100 * i / 48000 + math.pi / 2) + 0.5)
`;
      execFileSync('/usr/bin/python3', ['-I', '-c', check, path], { timeout: 10000 });
    } finally { await rm(directory, { recursive: true, force: true }); }
  } finally { stopAutomation = true; await automation.catch(() => {}); controller?.dispose(); document.dispose(); catalog.dispose(); await companion.close(); await host.close(); globalThis.fetch = previousFetch; await new Promise(resolve => server.close(resolve)); queue.dispose(); }
});
