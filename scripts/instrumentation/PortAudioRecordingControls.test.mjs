import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createLiveRecordingPreview } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/LiveRecordingPreview.mjs';
import { registerPortAudioCapture } from './PortAudioTrustedCapture.mjs';
import { createPortAudioRecordingControls } from './PortAudioRecordingControls.mjs';

const endpoint = { index: 0, name: 'Injected input', host_api: 'Fake backend', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 8000 };
const listing = devices => ({ backend: 'PortAudio / python-sounddevice', devices });
const settings = { sampleRate: 8000, duration: 4 / 8000, channels: 2, destination: 0, mode: 'append', startFrame: 0 };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate) { for (let n = 0; n < 100; n++) { if (predicate()) return; await sleep(5); } throw Error('Timed out waiting for recording state'); }

function fakeWorker(mode) {
  let starts = 0, closed = 0, finishCapture;
  const spawnProcess = () => {
    starts++; const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); let ended = false;
    const send = value => child.stdout.write(JSON.stringify(value) + '\n');
    const close = code => { if (ended) return; ended = true; closed++; child.stdout.end(); child.stderr.end(); setImmediate(() => child.emit('close', code, null)); };
    child.kill = signal => { if (mode === 'unconfirmed' && signal !== 'SIGKILL') return true; if (signal !== 'SIGKILL') send({ type: 'error', message: 'Capture cancelled' }); close(1); return true; };
    setImmediate(() => {
      if (ended) return;
      if (mode === 'startup-failure') { send({ type: 'error', message: 'Fixture input unavailable' }); close(1); return; }
      send({ type: 'ready', rate: 8000, channels: 2 });
      finishCapture = () => {
        const data = Buffer.alloc(16); [0, -32768, 0, 0, 0, 32767, 0, 0].forEach((n, i) => data.writeInt16LE(n, 2 * i));
        send({ type: 'pcm', data: data.subarray(0, 8).toString('base64') });
        send({ type: 'pcm', data: data.subarray(8).toString('base64') });
        send({ type: 'complete', report: { frames: 4, reported_stream_sample_rate: 8000, channels: 2 } }); close(0);
      };
      if (mode === 'hold' || mode === 'unconfirmed' || mode === 'manual') return;
      finishCapture();
    });
    return child;
  };
  return { spawnProcess, finish() { finishCapture(); }, get starts() { return starts; }, get closed() { return closed; } };
}
function setup(mode = 'complete', timeoutMs, verifyBusyInput) {
  const service = createApplicationDeviceService({}), enrollment = registerPortAudioCapture(service.trusted, endpoint, 2);
  const owner = service.trusted.permissionAdmin.createSession('trusted fixture'), principal = service.trusted.permissionAdmin.createPrincipal(owner, 'operator');
  const document = createWavRecordingDocument({ id: 'test.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  const fake = fakeWorker(mode), info = {}, canvas = { width: 32, height: 64, getContext: () => ({ clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }) };
  const preview = createLiveRecordingPreview({}, { canvas, info }); let current = listing([endpoint]); const updates = [];
  const controls = createPortAudioRecordingControls({ enrollment, principal, document, enumerate: async () => { if (current instanceof Error) throw current; return current; }, ...(verifyBusyInput ? { verifyBusyInput } : {}), preview, spawnProcess: fake.spawnProcess, intervalMs: 100, ...(timeoutMs ? { timeoutMs } : {}), onChange: value => updates.push(value) });
  return { service, enrollment, document, fake, info, controls, updates, setListing(value) { current = value; }, async dispose() { await controls.dispose(); document.dispose(); enrollment.dispose(); service.dispose(); } };
}

test('review is explicit, samples reach independent preview channels, and Apply retains the full capture', async () => {
  const c = setup();
  try {
    const description = await c.controls.prepare(settings); assert.equal(description.device, endpoint.name); assert.equal(c.fake.starts, 0);
    await c.controls.approve(); await waitFor(() => c.controls.state === 'review'); await sleep(120);
    assert.equal(c.fake.starts, 1); assert.match(c.info.textContent, /channel 1 peak 0\.000 \(exact silence\)/); assert.match(c.info.textContent, /channel 2 peak 1\.000 \(full scale; possible clipping\)/);
    assert.equal(c.controls.cleanupStatus, 'adapter-stop-completed'); await c.controls.apply();
    assert.equal(c.document.format.frames, 4); assert.equal(c.document.undo(), true); assert.equal(c.document.redo(), true);
  } finally { await c.dispose(); }
});

test('explicit stereo-right selection maps the second input to the chosen WAV channel', async () => {
  const c = setup();
  try {
    await c.controls.prepare({ ...settings, destination: 1, channelMix: 'stereo-right' }); await c.controls.approve();
    await waitFor(() => c.controls.state === 'review'); await c.controls.apply();
    const bytes = new DataView(c.document.snapshot());
    assert.equal(bytes.getInt16(44, true), 0); assert.equal(bytes.getInt16(46, true), -32768);
  } finally { await c.dispose(); }
});

test('denial and endpoint replacement before approval never open a stream', async () => {
  const c = setup();
  try {
    await c.controls.prepare(settings); c.controls.deny(); assert.equal(c.fake.starts, 0);
    await c.controls.prepare(settings); c.setListing(listing([{ ...endpoint, name: 'Replacement' }]));
    await assert.rejects(c.controls.approve(), /changed|unavailable|current/i); assert.equal(c.fake.starts, 0); assert.equal(c.document.format.frames, 0);
  } finally { await c.dispose(); }
});

test('invalid destination or document edits during review cannot start acquisition', async () => {
  const c = setup();
  try {
    await assert.rejects(c.controls.prepare({ ...settings, destination: 1 }), /configuration/);
    await c.controls.prepare(settings);
    c.document.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.1)] }, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    await assert.rejects(c.controls.approve(), /document changed/); assert.equal(c.fake.starts, 0);
  } finally { await c.dispose(); }
});

test('a missing endpoint before preparation cannot open a stream', async () => {
  const c = setup();
  try { c.setListing(listing([])); await assert.rejects(c.controls.prepare(settings), /changed|current|unavailable/i); assert.equal(c.fake.starts, 0); }
  finally { await c.dispose(); }
});

test('disappearance during capture cancels the worker and discards samples', async () => {
  const c = setup('hold');
  try {
    await c.controls.prepare(settings); await c.controls.approve(); assert.equal(c.controls.state, 'recording');
    c.setListing(listing([])); await waitFor(() => c.controls.state === 'invalidated'); await waitFor(() => c.fake.closed === 1);
    await assert.rejects(c.controls.apply(), /current/); assert.equal(c.document.format.frames, 0);
  } finally { await c.dispose(); }
});

test('revocation and explicit discard cancel active and staged recordings', async () => {
  const active = setup('hold');
  try {
    await active.controls.prepare(settings); await active.controls.approve(); await active.controls.revoke();
    assert.equal(active.fake.closed, 1); assert.equal(active.controls.state, 'idle'); assert.equal(active.document.format.frames, 0);
  } finally { await active.dispose(); }
  const staged = setup();
  try {
    await staged.controls.prepare(settings); await staged.controls.approve(); await waitFor(() => staged.controls.state === 'review');
    await staged.controls.discard(); assert.equal(staged.controls.state, 'idle'); assert.equal(staged.document.format.frames, 0);
  } finally { await staged.dispose(); }
});

test('changed capabilities after capture prevent staged Apply and clear preview', async () => {
  const c = setup();
  try {
    await c.controls.prepare(settings); await c.controls.approve(); await waitFor(() => c.controls.state === 'review');
    c.setListing(listing([{ ...endpoint, max_input_channels: 1 }]));
    await assert.rejects(c.controls.apply(), /changed|unavailable|current/i); assert.equal(c.document.format.frames, 0);
    assert.equal(c.controls.state, 'invalidated'); assert.equal(c.info.textContent, 'No live acquisition.');
  } finally { await c.dispose(); }
});

test('disposal stops an active acquisition and later device refresh cannot apply it', async () => {
  const c = setup('hold');
  try { await c.controls.prepare(settings); await c.controls.approve(); await c.controls.dispose(); assert.equal(c.fake.closed, 1); assert.equal(c.document.format.frames, 0); }
  finally { await c.dispose(); }
});

test('unconfirmed cleanup remains visible and prevents a successful disposal report', async () => {
  const c = setup('unconfirmed');
  try {
    await c.controls.prepare(settings); await c.controls.approve(); await c.controls.revoke();
    assert.equal(c.controls.cleanupStatus, 'timed-out');
    await assert.rejects(c.controls.dispose(), /cleanup is unconfirmed/); assert.equal(c.document.format.frames, 0);
    await waitFor(() => c.fake.closed === 1).catch(async () => { await sleep(3000); }); assert.equal(c.fake.closed, 1);
  } finally { await c.dispose(); }
});


test('startup failure reports the adapter reason and unconfirmed cleanup', async () => {
  const c = setup('startup-failure');
  try {
    await c.controls.prepare(settings); await c.controls.approve();
    await waitFor(() => c.updates.some(update => update.reason?.includes('Fixture input unavailable')));
    const update = c.updates.findLast(value => value.reason?.includes('Fixture input unavailable'));
    assert.match(update.reason, /Fixture input unavailable/);
    assert.equal(update.cleanupStatus, 'adapter-stop-failed');
    assert.equal(c.document.format.frames, 0);
  } finally { await c.dispose().catch(() => {}); }
});


test('active refresh reports the specific changed endpoint fields', async () => {
  const c = setup('hold');
  try {
    await c.controls.prepare(settings); await c.controls.approve();
    c.setListing(listing([{ ...endpoint, max_input_channels: 1 }]));
    await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
    assert.match(c.updates.findLast(value => value.state === 'invalidated').reason, /max_input_channels 2 -> 1/);
    assert.equal(c.fake.closed, 1);
  } finally { await c.dispose(); }
});

test('active discovery failures retain their reason and cancel capture', async () => {
  const c = setup('hold');
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(Error('fixture discovery failed'));
    await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
    assert.match(c.updates.findLast(value => value.state === 'invalidated').reason, /fixture discovery failed/);
    assert.equal(c.fake.closed, 1);
  } finally { await c.dispose(); }
});


test('reordering, unrelated devices, output capability and default rate changes do not invalidate the input', async () => {
  const c = setup('hold');
  try {
    await c.controls.prepare(settings); await c.controls.approve();
    c.setListing(listing([{ index: 9, name: 'Other', host_api: 'Fake backend', max_input_channels: 0, max_output_channels: 0, default_sample_rate: 0 }, { ...endpoint, max_output_channels: 4, default_sample_rate: 44100 }]));
    await sleep(250); assert.equal(c.controls.state, 'recording'); assert.equal(c.fake.closed, 0);
    await c.controls.discard(); assert.equal(c.fake.closed, 1); assert.equal(c.controls.cleanupStatus, 'adapter-stop-completed');
  } finally { await c.dispose(); }
});

test('explicit runtime unavailability invalidates capture', async () => {
  const c = setup('hold');
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing([{ ...endpoint, availability: 'unavailable' }]));
    await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
    assert.match(c.updates.findLast(value => value.state === 'invalidated').reason, /RUNTIME_UNAVAILABLE/); assert.equal(c.fake.closed, 1);
  } finally { await c.dispose(); }
});

test('zero busy channels are accepted only with an active verified worker, not after it stops', async () => {
  const c = setup('hold', undefined, async () => true);
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing([{ ...endpoint, max_input_channels: 0 }]));
    await waitFor(() => c.updates.some(value => value.event === 'verification' && value.busyInputVerified === true));
    assert.equal(c.controls.state, 'recording'); assert.equal(c.fake.closed, 0);
    await c.controls.discard();
    await assert.rejects(c.controls.prepare(settings), /changed|current|unavailable/i);
    assert.equal(c.document.format.frames, 0);
  } finally { await c.dispose(); }
});

test('verified busy listing permits completion and a normal listing is required before Apply', async () => {
  const c = setup('manual', undefined, async () => true);
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing([{ ...endpoint, max_input_channels: 0 }]));
    await waitFor(() => c.updates.some(value => value.event === 'verification' && value.busyInputVerified === true));
    c.setListing(listing([endpoint])); c.fake.finish(); await waitFor(() => c.controls.state === 'review');
    await c.controls.apply(); assert.equal(c.document.format.frames, 4); assert.equal(c.fake.closed, 1);
  } finally { await c.dispose(); }
});

test('zero input capability after worker completion still blocks Apply', async () => {
  const c = setup('complete', undefined, async () => true);
  try {
    await c.controls.prepare(settings); await c.controls.approve(); await waitFor(() => c.controls.state === 'review');
    c.setListing(listing([{ ...endpoint, max_input_channels: 0 }]));
    await assert.rejects(c.controls.apply(), /changed|current|unavailable/i); assert.equal(c.document.format.frames, 0);
    assert.equal(c.controls.state, 'invalidated');
  } finally { await c.dispose(); }
});

test('zero input channels fail closed when the worker cannot witness the original ALSA device', async () => {
  const c = setup('hold', undefined, async () => false);
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing([{ ...endpoint, max_input_channels: 0 }]));
    await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
    assert.ok(c.updates.some(value => value.event === 'verification' && value.busyInputVerified === false));
    assert.match(c.updates.findLast(value => value.state === 'invalidated').reason, /INPUT_CAPABILITY_CHANGED/);
    assert.equal(c.fake.closed, 1); await assert.rejects(c.controls.apply());
  } finally { await c.dispose(); }
});

test('a stalled busy-device witness times out, cancels and rejects Apply', async () => {
  const c = setup('hold', 100, () => new Promise(() => {}));
  try {
    await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing([{ ...endpoint, max_input_channels: 0 }]));
    await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
    assert.match(c.updates.findLast(value => value.state === 'invalidated').reason, /DISCOVERY_TIMEOUT.*Busy input verification timed out/);
    assert.equal(c.fake.closed, 1); await assert.rejects(c.controls.apply());
  } finally { await c.dispose(); }
});

test('busy witness does not override replacement, disappearance or explicit unavailability', async () => {
  for (const devices of [[], [{ ...endpoint, name: 'replacement', max_input_channels: 0 }], [{ ...endpoint, availability: 'unavailable', max_input_channels: 0 }]]) {
    const c = setup('hold', undefined, async () => true);
    try {
      await c.controls.prepare(settings); await c.controls.approve(); c.setListing(listing(devices));
      await waitFor(() => c.updates.some(value => value.state === 'invalidated'));
      assert.equal(c.fake.closed, 1); await assert.rejects(c.controls.apply());
    } finally { await c.dispose(); }
  }
});


test('malformed listings and discovery timeouts are distinguished and fail closed', async () => {
  for (const [value, expected] of [[{ backend: 'wrong', devices: [] }, /MALFORMED_DISCOVERY/], [new Promise(() => {}), /DISCOVERY_TIMEOUT/]]) {
    const c = setup('hold', 100);
    try {
      await c.controls.prepare(settings); await c.controls.approve(); c.setListing(value);
      await waitFor(() => c.updates.some(update => update.state === 'invalidated'));
      assert.match(c.updates.findLast(update => update.state === 'invalidated').reason, expected);
      assert.equal(c.fake.closed, 1);
    } finally { await c.dispose(); }
  }
});
