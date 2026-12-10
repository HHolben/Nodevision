// Native engineering window backend: all acquisitions in this test use an injected fake worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { appendFile, chmod, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNativeRecordingEngine } from './NativeRecordingEngine.mjs';
import { attachNativeRecordingPipe } from './NativeRecordingPipe.mjs';

const endpoint = { index: 0, name: 'Fixture input', host_api: 'Fixture API', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 8000 };
const listing = devices => ({ backend: 'PortAudio / python-sounddevice', devices });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate) { for (let i = 0; i < 1000; i++) { if (predicate()) return; await pause(5); } throw Error('Timed out waiting for fixture'); }
function fakeWorker(mode = 'complete') {
  let starts = 0, closed = 0; const signals = [];
  const spawnProcess = () => {
    starts++; const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); let ended = false;
    const send = value => child.stdout.write(JSON.stringify(value) + '\n');
    const close = code => { if (ended) return; ended = true; closed++; child.stdout.end(); child.stderr.end(); setImmediate(() => child.emit('close', code, null)); };
    child.kill = signal => { signals.push(signal); if (mode === 'startup-unresponsive' && signal !== 'SIGKILL') return true; send({ type: 'error', message: 'Capture cancelled' }); close(1); return true; };
    setImmediate(() => {
      if (ended || mode === 'startup-hold' || mode === 'startup-unresponsive') return; send({ type: 'ready', rate: 8000, channels: 2 });
      if (mode === 'hold') return;
      const bytes = Buffer.alloc(16); [0, -32768, 1000, 2000, -1000, -2000, 3000, 4000].forEach((n, i) => bytes.writeInt16LE(n, i * 2));
      send({ type: 'pcm', data: bytes.toString('base64') });
      if (mode === 'fail') { send({ type: 'error', message: 'Injected discontinuity' }); close(1); return; }
      send({ type: 'complete', report: { frames: 4, reported_stream_sample_rate: 8000, channels: 2 } }); close(0);
    });
    return child;
  };
  return { spawnProcess, signals, get starts() { return starts; }, get closed() { return closed; } };
}
async function setup(mode) {
  const directory = await mkdtemp(join(tmpdir(), 'nodevision-native-test-')), events = [], fake = fakeWorker(mode), plays = [];
  const playProcess = (command, args) => { plays.push({ command, args }); const child = new EventEmitter(); setImmediate(() => child.emit('close', 0)); return child; };
  let current = listing([endpoint]);
  const engine = createNativeRecordingEngine({ directory, enumerate: async () => current, spawnProcess: fake.spawnProcess, playProcess, send: value => events.push(value) });
  await engine.list();
  return { directory, engine, events, fake, plays, setListing(value) { current = value; }, async dispose() { await engine.dispose(); await rm(directory, { recursive: true, force: true }); } };
}
const config = { index: 0, sampleRate: 8000, duration: 4 / 8000, channels: 2 };

test('one-use review, shared preview, Apply, private revision-aware save and verified reopen', async () => {
  const c = await setup();
  try {
    const description = await c.engine.prepare(config); assert.equal(description.device, endpoint.name); assert.equal(c.fake.starts, 0);
    assert.ok(c.events.some(value => value.event === 'verification' && value.endpoint?.name === endpoint.name));
    await c.engine.approve(); await waitFor(() => c.events.some(e => e.event === 'state' && e.state === 'review')); await pause(120);
    assert.ok(c.events.some(e => e.event === 'preview' && e.lines.length && e.text.includes('channel 2')));
    const applied = await c.engine.apply(); assert.equal(applied.format.frames, 4); assert.equal(applied.cleanup, 'adapter-stop-completed');
    const saved = await c.engine.save(), reopened = await c.engine.reopen();
    assert.equal(saved.sha, reopened.sha); assert.equal(reopened.format.frames, 4); assert.equal(c.fake.closed, 1);
    const metadata = JSON.parse(await readFile(saved.metadataPath)); assert.equal(metadata.wavSha256, saved.sha); assert.equal(metadata.acquisition.device_name, endpoint.name);
    assert.equal((await stat(saved.wavPath)).mode & 0o777, 0o600); assert.equal((await stat(saved.metadataPath)).mode & 0o777, 0o600);
    await c.engine.play(); assert.deepEqual(c.plays, [{ command: 'paplay', args: [saved.wavPath] }]);
    await appendFile(saved.wavPath, 'changed'); await assert.rejects(c.engine.reopen(), /changed/); await assert.rejects(c.engine.play(), /changed/); assert.equal(c.plays.length, 1);
  } finally { await c.dispose(); }
});

test('denial, replacement before approval, and failed refresh cannot open a worker', async () => {
  const c = await setup();
  try {
    await c.engine.prepare(config); c.engine.deny(); assert.equal(c.fake.starts, 0);
    await c.engine.prepare(config); c.setListing(listing([{ ...endpoint, name: 'Replacement' }]));
    await assert.rejects(c.engine.approve(), /changed|current|unavailable/i); assert.equal(c.fake.starts, 0);
  } finally { await c.dispose(); }
  const d = await setup();
  try { await d.engine.prepare(config); d.setListing(null); await assert.rejects(d.engine.approve()); assert.equal(d.fake.starts, 0); }
  finally { await d.dispose(); }
});

test('disconnect and disposal close an active worker and reject staged samples', async () => {
  const c = await setup('hold');
  try {
    await c.engine.prepare(config); await c.engine.approve(); c.setListing(listing([]));
    await waitFor(() => c.events.some(e => e.event === 'state' && e.state === 'invalidated'));
    await waitFor(() => c.fake.closed === 1); await assert.rejects(c.engine.apply());
  } finally { await c.dispose(); }
  const d = await setup('hold');
  try { await d.engine.prepare(config); await d.engine.approve(); await d.engine.dispose(); assert.equal(d.fake.closed, 1); }
  finally { await d.dispose(); }
});

test('worker failure cannot be saved as a successful recording', async () => {
  const c = await setup('fail');
  try {
    await c.engine.prepare(config); await c.engine.approve(); await waitFor(() => c.fake.closed === 1); await pause(30);
    await assert.rejects(c.engine.apply()); await assert.rejects(c.engine.save());
  } finally { await c.dispose().catch(() => {}); }
});


test('pipe disposal interrupts a real coordinator waiting for its fake worker startup', async () => {
  const c = await setup('startup-hold'), input = new PassThrough(), responses = [];
  try {
    await c.engine.prepare(config);
    attachNativeRecordingPipe({ input, engine: c.engine, send: value => responses.push(value) });
    input.write(JSON.stringify({ id: 1, command: 'approve' }) + '\n');
    await waitFor(() => c.fake.starts === 1);
    input.write(JSON.stringify({ id: 2, command: 'dispose' }) + '\n');
    await waitFor(() => responses.some(value => value.id === 2));
    await waitFor(() => c.fake.closed === 1);
    assert.equal(responses.find(value => value.id === 2).error, undefined);
    await assert.rejects(c.engine.save());
  } finally { input.destroy(); await c.dispose().catch(() => {}); }
});


test('failed save retains the applied recording for a successful retry', async () => {
  const c = await setup();
  try {
    await c.engine.prepare(config); await c.engine.approve();
    await waitFor(() => c.events.some(e => e.event === 'state' && e.state === 'review')); await c.engine.apply();
    await chmod(c.directory, 0o755); await assert.rejects(c.engine.save(), /private recording directory/i);
    await chmod(c.directory, 0o700); const saved = await c.engine.save();
    assert.equal(saved.format.frames, 4); assert.equal((await c.engine.reopen()).format.frames, 4);
  } finally { await chmod(c.directory, 0o700); await c.dispose(); }
});

test('unresponsive startup is forcibly terminated and cleanup remains unconfirmed', async () => {
  const c = await setup('startup-unresponsive'), input = new PassThrough(), responses = [];
  try {
    await c.engine.prepare(config); attachNativeRecordingPipe({ input, engine: c.engine, send: value => responses.push(value) });
    input.write(JSON.stringify({ id: 1, command: 'approve' }) + '\n'); await waitFor(() => c.fake.starts === 1);
    input.write(JSON.stringify({ id: 2, command: 'dispose' }) + '\n');
    await waitFor(() => responses.some(value => value.id === 2));
    assert.match(responses.find(value => value.id === 2).error, /cleanup is unconfirmed/);
    await waitFor(() => c.fake.closed === 1); assert.deepEqual(c.fake.signals, ['SIGINT', 'SIGKILL']);
  } finally { input.destroy(); await c.dispose().catch(() => {}); }
});
