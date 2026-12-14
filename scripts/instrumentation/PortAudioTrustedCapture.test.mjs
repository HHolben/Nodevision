import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { createRecordingController } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Channel.mjs';
import { registerPortAudioCapture } from './PortAudioTrustedCapture.mjs';
import { createReviewedRecordingController } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';

const selected = { index: 0, name: 'Fixture input', host_api: 'Fake backend', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 8000 };
function fixture(mode = 'complete') {
  let starts = 0, closes = 0;
  return { get starts() { return starts; }, get closes() { return closes; }, spawn() {
    starts++; const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); let closed = false;
    const send = value => child.stdout.write(JSON.stringify(value) + '\n');
    const finish = code => { if (closed) return; closed = true; closes++; child.stdout.end(); child.stderr.end(); setImmediate(() => child.emit('close', code, null)); };
    child.kill = sig => { if (sig === 'SIGINT') { send({ type: 'error', message: 'Capture cancelled' }); finish(1); } else finish(1); return true; };
    setImmediate(() => {
      if (closed) return;
      if (mode === 'startup-failure') { send({ type: 'error', message: 'input unavailable' }); finish(1); return; }
      if (mode === 'startup-stderr') { child.stderr.write('Fixture startup error on stderr'); finish(1); return; }
      send({ type: 'ready', rate: 8000, channels: 2 });
      if (mode === 'wait') return;
      const bytes = Buffer.alloc(16); [1, -2, 3, -4, 5, -6, 7, -8].forEach((n, i) => bytes.writeInt16LE(n, i * 2));
      send({ type: 'pcm', data: bytes.subarray(0, 8).toString('base64') });
      send({ type: 'pcm', data: bytes.subarray(8).toString('base64') });
      if (mode === 'failure') { send({ type: 'error', message: 'PortAudio reported a discontinuity' }); finish(1); return; }
      send({ type: 'complete', report: { frames: 4, reported_stream_sample_rate: 8000, channels: 2 } }); finish(0);
    });
    return child;
  } };
}
function setup() {
  const service = createApplicationDeviceService({}), enrollment = registerPortAudioCapture(service.trusted, selected, 2);
  const owner = service.trusted.permissionAdmin.createSession('engineering test'), principal = service.trusted.permissionAdmin.createPrincipal(owner, 'operator');
  function grant() { for (const channelId of enrollment.channelIds) {
    const operation = { target: 'device', runtimeId: enrollment.runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
    service.trusted.permissionAdmin.decide(service.consumer.permissions.request(principal, operation), 'granted');
  } }
  return { service, enrollment, principal, grant, dispose() { enrollment.dispose(); service.dispose(); } };
}

test('trusted reviewed WAV controller uses the PortAudio adapter with an injected worker', async () => {
  const c = setup(), fake = fixture(), doc = createWavRecordingDocument({ id: 'mic.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  let done; const finished = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); },
    provider: { prepare({ settings, frames, onUpdate, onSamples }) { return c.enrollment.prepareReview({ principal: c.principal, sampleRate: settings.sampleRate, frames, onUpdate, onSamples, spawnProcess: fake.spawn }); } } });
  try {
    const description = controller.prepare({ sampleRate: 8000, duration: 4 / 8000, channels: 2, channelIds: [...c.enrollment.channelIds], unit: 'normalized', destination: 0, mode: 'append', startFrame: 0 });
    assert.equal(description.operation, 'acquisition'); assert.equal(fake.starts, 0);
    await controller.approve(); const result = await finished; assert.equal(result.state, 'review', result.reason); assert.equal(fake.closes, 1);
    controller.apply(); assert.equal(doc.undo(), true); assert.equal(doc.redo(), true);
    let saved; await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; });
    const decoded = decodeWav(saved); assert.deepEqual(decoded.channels.map(channel => Array.from({ length: 4 }, (_, i) => channelRaw(channel, i))), [[1, 3, 5, 7], [-2, -4, -6, -8]]);
  } finally { controller.dispose(); doc.dispose(); c.dispose(); }
});

test('revoking the reviewed principal after capture prevents applying staged samples', async () => {
  const c = setup(), fake = fixture(), doc = createWavRecordingDocument({ id: 'revoked.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  let done; const finished = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); },
    provider: { prepare({ settings, frames, onUpdate, onSamples }) { return c.enrollment.prepareReview({ principal: c.principal, sampleRate: settings.sampleRate, frames, onUpdate, onSamples, spawnProcess: fake.spawn }); } } });
  try {
    controller.prepare({ sampleRate: 8000, duration: 4 / 8000, channels: 2, channelIds: [...c.enrollment.channelIds], unit: 'normalized', destination: 0, mode: 'append', startFrame: 0 });
    await controller.approve(); assert.equal((await finished).state, 'review');
    c.service.trusted.permissionAdmin.disposePrincipal(c.principal);
    assert.throws(() => controller.apply(), /authorization is no longer current/); assert.equal(doc.format.frames, 0);
  } finally { controller.dispose(); doc.dispose(); c.dispose(); }
});

test('authorized streaming batches reach the existing recording controller, edit history and WAV', async () => {
  const c = setup(), f = fixture(), doc = createWavRecordingDocument({ id: 'mic.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  let review; const reviewed = new Promise(resolve => { review = resolve; });
  const controller = createRecordingController(doc, { createSession: ({ sampleRate, frames, onUpdate }) => c.enrollment.createSession({ principal: c.principal, sampleRate, frames, onUpdate, spawnProcess: f.spawn }), onChange: state => { if (state.state === 'review') review(); } });
  try {
    const settings = { sampleRate: 8000, duration: 4 / 8000, channels: 2, destination: 0, mode: 'append', startFrame: 0 };
    await assert.rejects(controller.start(settings), /authorization denied/); assert.equal(f.starts, 0);
    c.grant(); await controller.start(settings); await reviewed;
    const preview = decodeWav(controller.preview());
    assert.deepEqual(preview.channels.map(channel => Array.from({ length: 4 }, (_, i) => channelRaw(channel, i))), [[1, 3, 5, 7], [-2, -4, -6, -8]]);
    controller.apply(); assert.equal(doc.format.frames, 4); assert.equal(doc.undo(), true); assert.equal(doc.redo(), true);
    assert.equal(f.starts, 1); assert.equal(f.closes, 1);
  } finally { controller.dispose(); doc.dispose(); c.dispose(); }
});

test('cancellation closes the worker and discards the recording', async () => {
  const c = setup(), f = fixture('wait'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 8, spawnProcess: f.spawn });
    await session.start(); await session.cancel();
    assert.equal(session.state, 'cancelled'); assert.equal(session.cleanupStatus, 'adapter-stop-completed'); assert.equal(f.closes, 1);
    assert.throws(() => session.takeResult(), /unavailable/);
  } finally { c.dispose(); }
});

test('reported discontinuity discards partial samples even after the final block arrived', async () => {
  const c = setup(), f = fixture('failure'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 4, spawnProcess: f.spawn });
    await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.throws(() => session.takeResult(), /unavailable/);
    assert.equal(f.closes, 1);
  } finally { c.dispose(); }
});

test('a complete listing invalidates a disappeared endpoint and cancels an active session', async () => {
  const c = setup(), f = fixture('wait'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 8, spawnProcess: f.spawn });
    await session.start();
    assert.throws(() => c.enrollment.reconcile({ backend: 'PortAudio / python-sounddevice', devices: [{ ...selected, index: -1 }] }), /Invalid PortAudio/);
    assert.equal(session.state, 'active');
    assert.equal(c.enrollment.reconcile({ backend: 'PortAudio / python-sounddevice', devices: [] }), false);
    await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
    assert.throws(() => session.takeResult(), /unavailable/); assert.equal(f.closes, 1);
    assert.equal(c.enrollment.reconcile({ backend: 'PortAudio / python-sounddevice', devices: [selected] }), false);
  } finally { c.dispose(); }
});

test('a duplicate endpoint appearing during acquisition invalidates the lease and cancels the worker', async () => {
  const c = setup(), f = fixture('wait'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 8, spawnProcess: f.spawn });
    await session.start();
    assert.equal(c.enrollment.reconcile({ backend: 'PortAudio / python-sounddevice', devices: [selected, { ...selected, index: 8 }] }), false);
    await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
    assert.throws(() => session.takeResult(), /unavailable/); assert.equal(f.closes, 1);
    assert.equal(c.enrollment.reconcile({ backend: 'PortAudio / python-sounddevice', devices: [selected] }), false);
  } finally { c.dispose(); }
});

test('failed startup does not claim that resource cleanup was confirmed', async () => {
  const c = setup(), f = fixture('startup-failure'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 4, spawnProcess: f.spawn });
    await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(session.cleanupStatus, 'adapter-stop-failed');
    assert.equal(session.takeResult().frames, 0); assert.equal(f.closes, 1);
  } finally { c.dispose(); }
});

test('Python worker delivers fake PortAudio PCM through the actual cross-process protocol', async () => {
  const c = setup(); c.grant();
  const spawnProcess = (command, args, options) => spawn(command, args, { ...options, env: { ...process.env, PYTHONPATH: fileURLToPath(new URL('./test_fixtures', import.meta.url)) } });
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 4, spawnProcess });
    await session.start(); await session.closed;
    assert.equal(session.state, 'completed'); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
    const result = session.takeResult();
    assert.deepEqual(result.channels.map(channel => [...channel]), [[1 / 32768, 3 / 32768, 5 / 32768, 7 / 32768], [-2 / 32768, -4 / 32768, -6 / 32768, -8 / 32768]]);
  } finally { c.dispose(); }
});

test('worker closes its fake stream when the parent pipe closes', async () => {
  const dir = fileURLToPath(new URL('./test_fixtures', import.meta.url));
  const worker = fileURLToPath(new URL('./portaudio_stream_worker.py', import.meta.url));
  const child = spawn('python3', [worker, '--device', '0', '--expect-name', 'Fixture input', '--expect-host-api', 'Fake backend', '--rate', '8000', '--frames', '8000', '--channels', '2'],
    { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONPATH: dir, NV_FAKE_PORTAUDIO_IDLE: '1' } });
  let output = ''; child.stderr.resume();
  const result = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal })); });
  child.stdout.setEncoding('utf8'); child.stdout.on('data', chunk => { output += chunk; if (output.includes('"type":"ready"')) child.stdin.end(); });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 3000);
  try { const exit = await result; assert.equal(exit.code, 1); assert.equal(exit.signal, null); assert.match(output, /Capture cancelled/); }
  finally { clearTimeout(timeout); }
});

test('mutating a caller-owned listing cannot redirect the selected endpoint', async () => {
  const service = createApplicationDeviceService({}), selectedCopy = { ...selected }, enrollment = registerPortAudioCapture(service.trusted, selectedCopy, 2), f = fixture();
  const owner = service.trusted.permissionAdmin.createSession('test'), principal = service.trusted.permissionAdmin.createPrincipal(owner, 'operator');
  try {
    for (const channelId of enrollment.channelIds) {
      const op = { target: 'device', runtimeId: enrollment.runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
      service.trusted.permissionAdmin.decide(service.consumer.permissions.request(principal, op), 'granted');
    }
    selectedCopy.index = 9; selectedCopy.name = 'Replacement';
    let args;
    const session = enrollment.createSession({ principal, sampleRate: 8000, frames: 4, spawnProcess: (command, values, options) => { args = values; return f.spawn(command, values, options); } });
    await session.start(); await session.closed;
    assert.equal(args[args.indexOf('--device') + 1], '0'); assert.equal(args[args.indexOf('--expect-name') + 1], 'Fixture input');
    assert.equal(session.state, 'completed');
  } finally { enrollment.dispose(); service.dispose(); }
});


test('worker startup stderr remains visible when no protocol message arrives', async () => {
  const c = setup(), f = fixture('startup-stderr'); c.grant();
  try {
    const session = c.enrollment.createSession({ principal: c.principal, sampleRate: 8000, frames: 4, spawnProcess: f.spawn });
    await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.match(session.reason, /Fixture startup error on stderr/);
    assert.equal(session.cleanupStatus, 'adapter-stop-failed');
  } finally { c.dispose(); }
});
