// Nodevision/ApplicationSystem/Instrumentation/handoff/HandoffQueue.test.mjs
// These tests exercise proposal ownership and one-use bounded release without devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandoffQueue } from './HandoffQueue.mjs';

const proposal = { documentId: 'Notebook/a.wav', revision: 4, sampleRate: 8000, duration: .001, channels: 1, mode: 'append', startFrame: 0, destination: 0 };
test('only a claimed, released and completely transferred result is delivered once', () => {
  let time = 1000; const q = createHandoffQueue({ now: () => time }), peer = {};
  assert.throws(() => q.submit(proposal), /unavailable/); q.connect(peer); const { id } = q.submit(proposal);
  assert.throws(() => q.submit(proposal), /busy/); assert.throws(() => q.open(id), /unavailable/);
  assert.deepEqual(q.poll(peer).proposal, proposal); assert.throws(() => q.poll({}), /unavailable/);
  assert.throws(() => q.progress(peer, id, 'releasing'), /transition/);
  q.progress(peer, id, 'acquiring'); q.progress(peer, id, 'releasing'); assert.throws(() => q.begin(peer, id, { documentId: 'other.wav', revision: 4, frames: 8, sampleRate: 8000, channels: 1 }), /differs/);
  q.begin(peer, id, { documentId: proposal.documentId, revision: 4, frames: 8, sampleRate: 8000, channels: 1 });
  assert.throws(() => q.progress(peer, id, 'releasing'), /transition/);
  q.chunk(peer, id, 0, [[0, .25, -.25, 1]]); assert.throws(() => q.finish(peer, id), /incomplete/); assert.throws(() => q.open(id), /unavailable/);
  assert.throws(() => q.chunk(peer, id, 0, [[1]]), /Malformed/); q.chunk(peer, id, 4, [[0, 0, 0, 0]]); q.finish(peer, id, 'a'.repeat(64));
  assert.throws(() => q.submit(proposal), /busy/); assert.equal(q.open(id).frames, 8); assert.throws(() => q.open(id), /unavailable/);
  assert.deepEqual(q.read(id, 0, 4).channels[0], [0, .25, -.25, 1]); assert.throws(() => q.read(id, 0, 4), /range/); q.read(id, 4, 4);
  assert.throws(() => q.open(id), /unavailable/); assert.equal(q.check(peer, id).cancelled, true);
  assert.throws(() => q.progress(peer, id, 'releasing'), /ownership ended/);
  assert.equal(q.status(id).state, 'consumed'); time += 5001; assert.ok(q.submit(proposal).id);
});
test('cancellation, expiry and companion interruption discard unpublished data', () => {
  let time = 1000; const q = createHandoffQueue({ now: () => time, lifetimeMs: 1000 }), peer = {}; q.connect(peer);
  let { id } = q.submit(proposal); q.poll(peer); q.progress(peer, id, 'acquiring'); q.progress(peer, id, 'releasing'); q.begin(peer, id, { documentId: proposal.documentId, revision: 4, frames: 8, sampleRate: 8000, channels: 1 });
  q.chunk(peer, id, 0, [[0]]); q.cancel(id); assert.equal(q.check(peer, id).cancelled, true); assert.throws(() => q.finish(peer, id)); assert.throws(() => q.open(id));
  time += 5001; ({ id } = q.submit(proposal)); q.poll(peer); q.disconnect(peer); assert.equal(q.status(id).state, 'failed'); assert.throws(() => q.open(id));
  time += 5001; q.connect(peer); ({ id } = q.submit(proposal)); time += 1001; assert.equal(q.status(id).state, 'expired'); assert.throws(() => q.open(id));
});

test('an abandoned editor stops the request even while the companion remains connected', () => {
  let time = 1000; const q = createHandoffQueue({ now: () => time }), peer = {}; q.connect(peer);
  const { id } = q.submit(proposal); q.poll(peer); time += 15001;
  assert.equal(q.check(peer, id).cancelled, true); assert.equal(q.status(id).state, 'expired'); assert.throws(() => q.open(id), /unavailable/);
});

test('browser review permits a bounded focus pause while active acquisition retains the shorter lease', () => {
  let time = 1000; const q = createHandoffQueue({ now: () => time, reviewIdleMs: 120000, companionIdleMs: 60000 }), peer = {};
  q.connect(peer); const first = q.submit(proposal); q.poll(peer);
  time += 36000; assert.equal(q.check(peer, first.id).cancelled, false);
  time += 84001; assert.equal(q.check(peer, first.id).cancelled, true); assert.equal(q.status(first.id).state, 'expired');
  q.poll(peer); const second = q.submit(proposal); q.poll(peer); q.progress(peer, second.id, 'acquiring');
  time += 15001; assert.equal(q.check(peer, second.id).cancelled, true); assert.equal(q.status(second.id).state, 'expired'); q.dispose();
});

test('a pending request fails on disconnect and a new companion cannot inherit it', () => {
  const q = createHandoffQueue(), first = {}, second = {}; q.connect(first);
  const { id } = q.submit(proposal); q.disconnect(first); q.connect(second);
  assert.equal(q.status(id).state, 'failed'); assert.match(q.status(id).reason, /disconnected/); assert.equal(q.poll(second), null); q.dispose();
});

test('protected failures expose only a bounded, stage-specific diagnostic', () => {
  const q = createHandoffQueue(), peer = {}; q.connect(peer);
  const { id } = q.submit(proposal); q.poll(peer); q.fail(peer, id, 'native');
  assert.equal(q.status(id).reason, 'Protected native service is unavailable.'); q.dispose();
});
