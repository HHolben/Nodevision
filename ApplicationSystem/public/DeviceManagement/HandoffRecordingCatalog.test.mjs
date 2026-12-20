// Nodevision/ApplicationSystem/public/DeviceManagement/HandoffRecordingCatalog.test.mjs
// This module tests the ordinary editor's released-result validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createHandoffRecordingCatalog, createHandoffRecordingProvider } from './HandoffRecordingCatalog.mjs';

test('microphone requests report submission, approval and expiry with recovery', async () => {
  const id = 'a'.repeat(48), updates = []; let polls = 0;
  const request = async path => {
    if (path === '/requests') return { id };
    if (path.endsWith('/cancel')) return {};
    if (path.endsWith(id)) return { state: ++polls === 1 ? 'reviewing' : 'expired' };
    throw Error(`Unexpected request: ${path}`);
  };
  const provider = createHandoffRecordingProvider({ id: 'a.wav', revision: 0 }, { request, checkProtocolStates: true, statusMessages: { submitting: 'Submitting recording request', submitted: 'Recording request submitted', reviewing: 'Recording request received' } });
  const session = provider.prepare({ settings: { sampleRate: 8000, duration: 1, channels: 1, channelIds: ['input-1'], mode: 'append', startFrame: 0, destination: 0 }, frames: 8000, onUpdate: update => updates.push(update.reason) }).decide('approve');
  await session.start(); await session.closed;
  assert.ok(updates.includes('Submitting recording request'));
  assert.ok(updates.includes('Recording request submitted'));
  assert.ok(updates.includes('Recording request received'));
  assert.equal(session.state, 'faulted'); assert.match(session.reason, /expired.*new recording/i);
});

test('an unknown microphone protocol state fails with a version recovery hint', async () => {
  const id = 'b'.repeat(48);
  const request = async path => path === '/requests' ? { id } : path.endsWith('/cancel') ? {} : { state: 'unknown-future-state' };
  const provider = createHandoffRecordingProvider({ id: 'a.wav', revision: 0 }, { request, checkProtocolStates: true });
  const session = provider.prepare({ settings: { sampleRate: 8000, duration: 1, channels: 1, channelIds: ['input-1'], mode: 'append', startFrame: 0, destination: 0 }, frames: 8000 }).decide('approve');
  await session.start(); await session.closed;
  assert.equal(session.state, 'faulted'); assert.match(session.reason, /incompatible.*update.*reload/i);
});

test('finite but corrupted released samples are discarded and the remote result is cancelled', async () => {
  const previous = globalThis.fetch, id = 'a'.repeat(48), bytes = Buffer.alloc(8); bytes.writeFloatLE(0, 0); bytes.writeFloatLE(.25, 4); const sha256 = createHash('sha256').update(bytes).digest('hex');
  let cancelled = false;
  globalThis.fetch = async (path, options = {}) => {
    let value;
    if (path.endsWith('/status')) value = { available: true };
    else if (path.endsWith('/requests')) value = { id };
    else if (path.endsWith(`/requests/${id}`)) value = { state: 'completed' };
    else if (path.endsWith('/result') && options.method === 'POST') value = { documentId: 'a.wav', revision: 2, frames: 2, sampleRate: 8000, channels: 1, sha256 };
    else if (path.endsWith('/result/0/2')) value = { offset: 0, channels: [[0, .5]] };
    else if (path.endsWith('/cancel')) { cancelled = true; value = { ok: true }; }
    else throw Error(`Unexpected request: ${path}`);
    return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const catalog = createHandoffRecordingCatalog(); let samples = 0;
  try {
    await catalog.refresh(); const [choice] = catalog.catalog.list(), profile = catalog.resolve(choice.id, choice.instanceId), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0] };
    const settings = profile.configure({ sampleRate: 8000, duration: .00025, destination: 0, mode: 'append', startFrame: 0 }, selected);
    const review = profile.createProvider(selected, { id: 'a.wav', revision: 2 }).prepare({ settings, frames: 2, onSamples: () => samples++ });
    const session = review.decide('approve'); await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.match(session.reason, /integrity/); assert.equal(samples, 0); assert.equal(cancelled, true); assert.throws(() => session.takeResult(), /unavailable/);
  } finally { catalog.dispose(); globalThis.fetch = previous; }
});

test('concurrent cancellation waits for the same confirmed isolated cleanup', async () => {
  const id = 'e'.repeat(48); let acknowledge, submitted = false;
  const confirmation = new Promise(resolve => { acknowledge = resolve; });
  const request = async path => { if (path === '/requests') { submitted = true; return { id }; } if (path.endsWith('/cancel')) return { cleanupRequired: true }; if (path.endsWith(id)) return { state: 'acquiring' }; throw Error(`Unexpected request: ${path}`); };
  const provider = createHandoffRecordingProvider({ id: 'a.wav', revision: 1 }, { request, waitForCancellation: () => confirmation });
  const review = provider.prepare({ settings: { sampleRate: 8000, duration: 1, channels: 1, channelIds: ['input-1'], mode: 'append', startFrame: 0, destination: 0 }, frames: 8000 });
  const session = review.decide('approve'); await session.start();
  for (let i = 0; i < 50 && !submitted; i++) await new Promise(resolve => setTimeout(resolve, 1));
  review.revoke(); const first = session.cancel(), second = session.cancel(); assert.equal(first, second);
  let finished = false; first.then(() => { finished = true; }); await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(finished, false); assert.equal(session.cleanupStatus, 'pending'); acknowledge(); await first;
  assert.equal(session.cleanupStatus, 'adapter-stop-completed'); assert.equal(session.state, 'cancelled');
});

test('early stop reaches the server even before the workspace status poll catches up', async () => {
  const id = 'f'.repeat(48); let stopped = false, submitted = false;
  const request = async path => { if (path === '/requests') { submitted = true; return { id }; } if (path.endsWith('/stop')) { stopped = true; return {}; } if (path.endsWith('/cancel')) return {}; if (path.endsWith(id)) return { state: 'reviewing' }; throw Error(`Unexpected request: ${path}`); };
  const provider = createHandoffRecordingProvider({ id: 'a.wav', revision: 1 }, { request });
  const review = provider.prepare({ settings: { sampleRate: 8000, duration: 1, channels: 1, channelIds: ['input-1'], mode: 'append', startFrame: 0, destination: 0 }, frames: 8000 });
  const session = review.decide('approve'); await session.start();
  for (let i = 0; i < 50 && !submitted; i++) await new Promise(resolve => setTimeout(resolve, 1));
  const pending = session.stop(); await new Promise(resolve => setTimeout(resolve, 1)); assert.equal(stopped, true);
  await session.cancel(); await pending;
});

test('a changed document revision rejects a fully received release', async () => {
  const previous = globalThis.fetch, id = 'b'.repeat(48), bytes = Buffer.alloc(8); bytes.writeFloatLE(.25, 4); const sha256 = createHash('sha256').update(bytes).digest('hex');
  let deliver; const waiting = new Promise(resolve => { deliver = resolve; }); let reading = false;
  globalThis.fetch = async (path, options = {}) => {
    let value;
    if (path.endsWith('/status')) value = { available: true };
    else if (path.endsWith('/requests')) value = { id };
    else if (path.endsWith(`/requests/${id}`)) value = { state: 'completed' };
    else if (path.endsWith('/result') && options.method === 'POST') value = { documentId: 'a.wav', revision: 2, frames: 2, sampleRate: 8000, channels: 1, sha256 };
    else if (path.endsWith('/result/0/2')) { reading = true; await waiting; value = { offset: 0, channels: [[0, .25]] }; }
    else throw Error(`Unexpected request: ${path}`);
    return new Response(JSON.stringify(value), { status: 200 });
  };
  const catalog = createHandoffRecordingCatalog(), document = { id: 'a.wav', revision: 2 }; let samples = 0;
  try {
    await catalog.refresh(); const [choice] = catalog.catalog.list(), profile = catalog.resolve(choice.id, choice.instanceId), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0] };
    const settings = profile.configure({ sampleRate: 8000, duration: .00025, destination: 0, mode: 'append', startFrame: 0 }, selected);
    const session = profile.createProvider(selected, document).prepare({ settings, frames: 2, onSamples: () => samples++ }).decide('approve'); await session.start();
    for (let i = 0; i < 100 && !reading; i++) await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(reading, true); document.revision++; deliver(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.match(session.reason, /WAV changed/); assert.equal(samples, 0);
  } finally { deliver(); catalog.dispose(); globalThis.fetch = previous; }
});

test('multi-chunk stereo transfer preserves the protected digest ordering', async () => {
  const previous = globalThis.fetch, id = 'c'.repeat(48), hash = createHash('sha256');
  const part = (offset, count) => [Array.from({ length: count }, (_, i) => (offset + i) % 2 ? .25 : 0), Array.from({ length: count }, (_, i) => (offset + i) % 2 ? -.5 : 0)];
  for (const [offset, count] of [[0, 8192], [8192, 1]]) for (const channel of part(offset, count)) { const bytes = Buffer.alloc(channel.length * 4); channel.forEach((value, index) => bytes.writeFloatLE(value, index * 4)); hash.update(bytes); }
  const sha256 = hash.digest('hex');
  globalThis.fetch = async (path, options = {}) => {
    let value; const match = /\/result\/(\d+)\/(\d+)$/.exec(path);
    if (path.endsWith('/status')) value = { available: true };
    else if (path.endsWith('/requests')) value = { id };
    else if (path.endsWith(`/requests/${id}`)) value = { state: 'completed' };
    else if (path.endsWith('/result') && options.method === 'POST') value = { documentId: 'a.wav', revision: 0, frames: 8193, sampleRate: 8000, channels: 2, sha256 };
    else if (match) value = { offset: Number(match[1]), channels: part(Number(match[1]), Number(match[2])) };
    else throw Error(`Unexpected request: ${path}`);
    return new Response(JSON.stringify(value), { status: 200 });
  };
  const catalog = createHandoffRecordingCatalog();
  try {
    await catalog.refresh(); const [choice] = catalog.catalog.list(), profile = catalog.resolve(choice.id, choice.instanceId), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = profile.configure({ sampleRate: 8000, duration: 8193 / 8000, destination: 0, mode: 'append', startFrame: 0 }, selected);
    const session = profile.createProvider(selected, { id: 'a.wav', revision: 0 }).prepare({ settings, frames: 8193 }).decide('approve'); await session.start(); await session.closed;
    assert.equal(session.state, 'completed', session.reason); const result = session.takeResult(); assert.equal(result.frames, 8193); assert.equal(result.channels[0][8191], .25); assert.equal(result.channels[1][8191], -.5);
  } finally { catalog.dispose(); globalThis.fetch = previous; }
});

test('a stalled status request times out without overlapping background polls', { timeout: 13000 }, async () => {
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = (_path, { signal }) => new Promise((_resolve, reject) => { calls++; signal.addEventListener('abort', () => reject(Error('aborted')), { once: true }); });
  const catalog = createHandoffRecordingCatalog();
  try {
    await assert.rejects(catalog.refresh(), /timed out/); assert.equal(calls, 1);
    assert.equal(catalog.status, 'The workspace handoff status could not be reached.'); assert.deepEqual(catalog.catalog.list(), []);
  } finally { catalog.dispose(); globalThis.fetch = previous; }
});
