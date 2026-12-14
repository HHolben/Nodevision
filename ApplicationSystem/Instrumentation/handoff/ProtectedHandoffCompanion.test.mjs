// Nodevision/ApplicationSystem/Instrumentation/handoff/ProtectedHandoffCompanion.test.mjs
// This module checks that proposals alone cannot start a protected acquisition.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandoffQueue } from './HandoffQueue.mjs';
import { startProtectedHandoffCompanion } from './ProtectedHandoffCompanion.mjs';

const proposal = { documentId: 'Notebook/a.wav', revision: 0, sampleRate: 8000, duration: .016, channels: 1, mode: 'append', startFrame: 0, destination: 0 };
const wait = async fn => { for (let i = 0; i < 150; i++) { if (fn()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('Timed out.'); };
test('denied or cancelled untrusted proposals never connect to the native host', async () => {
  for (const cancel of [false, true]) {
    const queue = createHandoffQueue(), owner = {}, gate = { ordinaryUid: process.getuid() + 1, async assertCurrent() {} }; let opened = 0, entered = false;
    const connect = async () => { queue.connect(owner); return { async request(operation, args = {}) { return ({ poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), fail: () => queue.fail(owner, args.id) })[operation](); }, close() { queue.disconnect(owner); } }; };
    const companion = await startProtectedHandoffCompanion({ gate, connect, makeNative: () => ({ async connect() { opened++; throw Error('Unexpected native connection.'); }, close() {} }),
      makeReview: async () => ({ proposal: ({ signal }) => { entered = true; return cancel ? new Promise(resolve => signal.addEventListener('abort', () => resolve(false), { once: true })) : false; }, selectInput() { throw Error('Unexpected selection.'); }, dispose() {} }) });
    try { await wait(() => queue.available()); const { id } = queue.submit(proposal); await wait(() => entered); if (cancel) queue.cancel(id); await wait(() => ['failed', 'cancelled'].includes(queue.status(id).state)); assert.equal(opened, 0); assert.throws(() => queue.open(id)); }
    finally { await companion.close(); }
  }
});

test('a malicious ordinary handoff server cannot bypass independent proposal validation', async () => {
  let polled = false, reviews = 0, opened = 0;
  const gate = { ordinaryUid: process.getuid() + 1, async assertCurrent() {} };
  const companion = await startProtectedHandoffCompanion({ gate,
    connect: async () => ({ async request(operation) { if (operation === 'poll') { polled = true; return { id: 'a'.repeat(48), expiresAt: Date.now() + 10000, proposal: { ...proposal, channels: 999 } }; } throw Error('Unexpected operation.'); }, close() {} }),
    makeReview: async () => ({ proposal() { reviews++; return true; }, selectInput() { throw Error('Unexpected selection.'); }, dispose() {} }),
    makeNative: () => ({ connect() { opened++; throw Error('Unexpected native connection.'); }, close() {} }) });
  try { await wait(() => polled); await new Promise(resolve => setTimeout(resolve, 50)); assert.equal(reviews, 0); assert.equal(opened, 0); }
  finally { await companion.close(); }
});

test('a denied protected release never opens or publishes a result', async () => {
  const queue = createHandoffQueue(), owner = {}, gate = { ordinaryUid: process.getuid() + 1, async assertCurrent() {} }; let opened = 0;
  const connect = async () => { queue.connect(owner); return { async request(operation, args = {}) { return ({ poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id) })[operation](); }, close() { queue.disconnect(owner); } }; };
  const native = { async discover() { return [{ id: 'portaudio-fixture', instanceId: 'fixture', name: 'Synthetic', availability: 'needs-enrollment' }]; },
    async enroll() { return [{ id: 'input', instanceId: 'enrolled', availability: 'available', channels: ['input-1'], channelUnits: ['normalized'] }]; },
    async prepare() {}, async start() {}, async status() { return { state: 'completed', cleanupStatus: 'adapter-stop-completed' }; }, async releaseResult() {}, async releaseStatus() { return { state: 'failed' }; }, async openResult() { opened++; }, close() {} };
  const companion = await startProtectedHandoffCompanion({ gate, connect, makeNative: () => ({ async connect() { return native; }, close() {} }), makeReview: async () => ({ async proposal() { return true; }, async selectInput() { return true; }, dispose() {} }) });
  try { await wait(() => queue.available()); const { id } = queue.submit(proposal); await wait(() => queue.status(id).state === 'failed'); assert.equal(opened, 0); assert.throws(() => queue.open(id)); }
  finally { await companion.close(); }
});

test('a malicious ordinary server cannot replay a previously reviewed proposal', async () => {
  let reviews = 0, polls = 0; const gate = { ordinaryUid: process.getuid() + 1, async assertCurrent() {} }, item = { id: 'd'.repeat(48), expiresAt: Date.now() + 30000, proposal };
  const companion = await startProtectedHandoffCompanion({ gate,
    connect: async () => ({ async request(operation) { if (operation === 'poll') { polls++; return item; } if (operation === 'fail') return null; if (operation === 'check') return { cancelled: false }; throw Error('Unexpected operation.'); }, close() {} }),
    makeNative: () => ({ connect() { throw Error('Unexpected native connection.'); }, close() {} }),
    makeReview: async () => ({ async proposal() { reviews++; return false; }, selectInput() { throw Error('Unexpected selection.'); }, dispose() {} }) });
  try { await wait(() => polls >= 2); assert.equal(reviews, 1); }
  finally { await companion.close(); }
});

test('inactive protected desktop waits without review or native access until its seat is active', async () => {
  const queue = createHandoffQueue(), owner = {}; let active = true, reviews = 0, opened = 0;
  const gate = { ordinaryUid: process.getuid() + 1, async assertCurrent(options) { if (!active && !options?.allowInactive) throw Error('Session inactive.'); } };
  const connect = async () => { queue.connect(owner); return { async request(operation, args = {}) { return ({ poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id, args.stage) })[operation](); }, close() { queue.disconnect(owner); } }; };
  const companion = await startProtectedHandoffCompanion({ gate, connect, makeNative: () => ({ async connect() { opened++; throw Error('Unexpected native connection.'); }, close() {} }),
    makeReview: async () => ({ async proposal() { reviews++; return false; }, selectInput() {}, dispose() {} }) });
  try {
    await wait(() => queue.available()); active = false; const { id } = queue.submit(proposal);
    await wait(() => queue.status(id).state === 'waiting-desktop'); await new Promise(resolve => setTimeout(resolve, 600));
    assert.equal(reviews, 0); assert.equal(opened, 0); active = true;
    await wait(() => reviews === 1); await wait(() => queue.status(id).state === 'failed'); assert.equal(opened, 0);
  } finally { await companion.close(); queue.dispose(); }
});

test('cancelling while the protected desktop is inactive prevents a later prompt', async () => {
  const queue = createHandoffQueue(), owner = {}; let active = true, reviews = 0;
  const gate = { ordinaryUid: process.getuid() + 1, async assertCurrent(options) { if (!active && !options?.allowInactive) throw Error('Inactive.'); } };
  const connect = async () => { queue.connect(owner); return { async request(operation, args = {}) { return ({ poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id, args.stage) })[operation](); }, close() { queue.disconnect(owner); } }; };
  const companion = await startProtectedHandoffCompanion({ gate, connect, makeNative: () => ({ connect() { throw Error('Unexpected native access.'); }, close() {} }),
    makeReview: async () => ({ proposal() { reviews++; return true; }, selectInput() {}, dispose() {} }) });
  try {
    await wait(() => queue.available()); active = false; const { id } = queue.submit(proposal); await wait(() => queue.status(id).state === 'waiting-desktop');
    queue.cancel(id); await new Promise(resolve => setTimeout(resolve, 650)); active = true; await new Promise(resolve => setTimeout(resolve, 650));
    assert.equal(queue.status(id).state, 'cancelled'); assert.equal(reviews, 0);
  } finally { await companion.close(); queue.dispose(); }
});
