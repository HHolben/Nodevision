// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.test.mjs
// These tests cover workspace ownership, explicit release and cancellation acknowledgments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneSessions } from './BrowserMicrophoneSessions.mjs';

const proposal = { documentId: 'Notebook/example.wav', revision: 7, sampleRate: 8000, duration: .001, channels: 1, mode: 'append', startFrame: 0, destination: 0 };
function fixture(now = Date.now) {
  let companion, closed = false;
  const sessions = createBrowserMicrophoneSessions({ now, startOrigin: async options => { companion = options.companion; return { launchUrl: 'http://isolated.invalid/launch', async close() { closed = true; } }; } });
  return { sessions, call: body => companion(body), get closed() { return closed; } };
}

test('only a valid authorized output count is available and submissions must match it', async () => {
  const f = fixture();
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone');
    for (const outputChannels of [undefined, 0, 3, '1']) {
      f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels });
      assert.equal(f.sessions.status(id, 'session-a').available, false);
      assert.throws(() => f.sessions.request(id, 'session-a', 'submit', proposal), /Authorize/);
    }
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 2 });
    assert.equal(f.sessions.status(id, 'session-a').outputChannels, 2);
    assert.throws(() => f.sessions.request(id, 'session-a', 'submit', proposal), /channels.*authorized/i);
    assert.ok(f.sessions.request(id, 'session-a', 'submit', { ...proposal, channels: 2 }).id);
  } finally { await f.sessions.dispose(); }
});

test('one authenticated workspace session receives only a complete explicitly released result', async () => {
  const f = fixture();
  try {
    const { id } = await f.sessions.create('session-a', 'Requested microphone');
    assert.throws(() => f.sessions.status(id, 'session-b'), /unavailable/);
    assert.throws(() => f.sessions.request(id, 'session-a', 'submit', proposal), /Authorize/);
    assert.equal(f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 }).requestedLabel, 'Requested microphone');
    const request = f.sessions.request(id, 'session-a', 'submit', proposal);
    assert.throws(() => f.sessions.request(id, 'session-a', 'submit', proposal), /busy/);
    assert.throws(() => f.sessions.request(id, 'session-a', 'open', request.id), /unavailable/);
    assert.deepEqual(f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 }).proposal.proposal, proposal);
    assert.throws(() => f.call({ action: 'begin', id: request.id, header: {} }), /differs/);
    f.call({ action: 'progress', id: request.id, state: 'acquiring' });
    f.call({ action: 'progress', id: request.id, state: 'releasing' });
    assert.throws(() => f.call({ action: 'begin', id: request.id, header: { documentId: proposal.documentId, revision: 8, frames: 8, sampleRate: 8000, channels: 1 } }), /differs/);
    f.call({ action: 'begin', id: request.id, header: { documentId: proposal.documentId, revision: 7, frames: 8, sampleRate: 8000, channels: 1 } });
    f.call({ action: 'chunk', id: request.id, offset: 0, channels: [[0, .25, -.25, 0, 0, 0, 0, 0]] });
    f.call({ action: 'finish', id: request.id, sha256: 'a'.repeat(64) });
    assert.equal(f.sessions.request(id, 'session-a', 'open', request.id).revision, 7);
    assert.throws(() => f.sessions.request(id, 'session-a', 'open', request.id), /unavailable/);
    assert.equal(f.sessions.request(id, 'session-a', 'read', request.id, 0, 8).channels[0][1], .25);
    assert.throws(() => f.sessions.request(id, 'session-a', 'read', request.id, 0, 8), /range/);
    await f.sessions.close(id, 'session-a'); assert.equal(f.closed, true);
  } finally { await f.sessions.dispose(); }
});

test('a human review survives a workspace focus pause but still expires with its owner', async () => {
  let now = 1000; const f = fixture(() => now);
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone');
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    const request = f.sessions.request(id, 'session-a', 'submit', proposal);
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    now += 36000;
    assert.equal(f.call({ action: 'check', id: request.id }).cancelled, false);
    assert.equal(f.sessions.status(id, 'session-a').available, true);
    now += 120001;
    assert.equal(f.call({ action: 'check', id: request.id }).state, 'expired');
    assert.throws(() => f.sessions.request(id, 'session-a', 'open', request.id), /unavailable/);
    assert.throws(() => f.sessions.status(id, 'wrong-owner'), /unavailable/);
  } finally { await f.sessions.dispose(); }
});

test('an abandoned workspace still closes the isolated server after the bounded lease', async () => {
  let now = 1000; const f = fixture(() => now);
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone');
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    now += 180001;
    await new Promise(resolve => setTimeout(resolve, 2200));
    assert.equal(f.closed, true);
    assert.throws(() => f.sessions.status(id, 'session-a'), /unavailable/);
  } finally { await f.sessions.dispose(); }
});

test('an active workspace and microphone remain connected past ten minutes', async () => {
  let now = 1000; const f = fixture(() => now);
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone');
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    now += 600001;
    f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    assert.equal(f.sessions.status(id, 'session-a').available, true);
    await new Promise(resolve => setTimeout(resolve, 2200));
    assert.equal(f.closed, false);
    assert.equal(f.sessions.status(id, 'session-a').available, true);
    assert.equal(f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 }).ready, true);
  } finally { await f.sessions.dispose(); }
});

test('an unopened microphone surface cannot be kept alive by workspace polling', async () => {
  let now = 1000; const f = fixture(() => now);
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone');
    now += 60001;
    assert.equal(f.sessions.status(id, 'session-a').available, false);
    await new Promise(resolve => setTimeout(resolve, 2200));
    assert.equal(f.closed, true);
    assert.throws(() => f.sessions.status(id, 'session-a'), /unavailable/);
  } finally { await f.sessions.dispose(); }
});

test('active cancellation requires an isolated cleanup acknowledgment and cannot release data', async () => {
  const f = fixture();
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone'); f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    const request = f.sessions.request(id, 'session-a', 'submit', proposal); f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    f.call({ action: 'progress', id: request.id, state: 'acquiring' });
    assert.equal(f.sessions.request(id, 'session-a', 'cancel', request.id).cleanupRequired, true);
    assert.equal(f.sessions.request(id, 'session-a', 'cleanup', request.id).confirmed, false);
    assert.equal(f.call({ action: 'check', id: request.id }).cancelled, true);
    f.call({ action: 'cancelled', id: request.id }); assert.equal(f.sessions.request(id, 'session-a', 'cleanup', request.id).confirmed, true);
    assert.throws(() => f.call({ action: 'progress', id: request.id, state: 'releasing' }), /ownership ended/);
    assert.throws(() => f.sessions.request(id, 'session-a', 'open', request.id), /unavailable/);
  } finally { await f.sessions.dispose(); }
});

test('closing the isolated window fails an outstanding request', async () => {
  const f = fixture();
  try {
    const { id } = await f.sessions.create('session-a', 'Microphone'); f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    const request = f.sessions.request(id, 'session-a', 'submit', proposal); f.call({ action: 'poll', ready: true, label: 'Selected microphone', outputChannels: 1 });
    f.call({ action: 'close' }); assert.equal(f.sessions.status(id, 'session-a').available, false);
    assert.equal(f.sessions.request(id, 'session-a', 'status', request.id).state, 'failed');
  } finally { await f.sessions.dispose(); }
});
