// Nodevision/ApplicationSystem/Instrumentation/deployment/LinuxTrustedReview.test.mjs
// This module tests protected review decisions with a synthetic desktop and dialog runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxTrustedReview } from './LinuxTrustedReview.mjs';

test('protected reviews describe their scope and escape device and document names', async () => {
  let details, allowed = true; const gate = { environment: { WAYLAND_DISPLAY: 'wayland-fixture' }, async assertCurrent() { if (!allowed) throw Error('Desktop changed'); } };
  const dialogs = await createLinuxTrustedReview({ gate, inspect: async () => ({ path: '/usr/bin/zenity', sha256: 'fixture' }), run: async (path, args, options) => { details = { path, args, options }; return true; } });
  try {
    assert.equal(await dialogs.proposal({ proposal: { documentId: 'a.wav', revision: 2 }, ordinaryUid: 1000 }), true);
    assert.match(details.args.join(' '), /Workspace-supplied document label \(not authenticated\)/);
    assert.match(details.args.join(' '), /\n/);
    assert.equal(await dialogs.enrollment({ candidate: { name: '<fake>\u202etest', availability: 'needs-enrollment' } }), true);
    assert.equal(details.path, '/usr/bin/zenity'); assert.match(details.args.join(' '), /&lt;fake&gt; test/); assert.match(details.args.join(' '), /does not authorize recording/);
    assert.equal(await dialogs.acquisition({ description: { device: 'Input', operation: 'acquisition', accessMode: 'read', channels: ['input-1'], sampleRate: 48000, maxFrames: 240000, access: 'exclusive', lifetime: 'once' } }), true);
    assert.match(details.args.join(' '), /48000 Hz; frames: 240000/);
    assert.equal(await dialogs.release({ destination: { documentId: 'Notebook/a&b.wav', revision: 2 }, description: { device: 'Input' } }), true);
    assert.match(details.args.join(' '), /a&amp;b\.wav/); assert.match(details.args.join(' '), /cannot recall/);
    allowed = false; assert.equal(await dialogs.release({ destination: {}, description: {} }), false);
  } finally { dialogs.dispose(); }
});

test('a cancelled or overlapping review never approves', async () => {
  let finish, started; const entered = new Promise(resolve => { started = resolve; });
  const gate = { environment: {}, async assertCurrent() {} };
  const dialogs = await createLinuxTrustedReview({ gate, inspect: async () => ({ path: '/usr/bin/zenity', sha256: 'fixture' }), run: () => { started(); return new Promise(resolve => { finish = resolve; }); } });
  const abort = new AbortController();
  try {
    const pending = dialogs.enrollment({ candidate: { name: 'Input' }, signal: abort.signal }); await entered;
    assert.equal(await dialogs.acquisition({ description: {} }), false); abort.abort(); finish(true); assert.equal(await pending, false);
  } finally { dialogs.dispose(); }
});

test('switching away aborts every pending protected approval and cannot approve it', { timeout: 8000 }, async () => {
  for (const kind of ['proposal', 'selectInput', 'enrollment', 'acquisition', 'release']) {
    let active = true, started, aborted = false; const entered = new Promise(resolve => { started = resolve; });
    const gate = { environment: {}, async assertCurrent() { if (!active) throw Error('Inactive or locked.'); } };
    const dialogs = await createLinuxTrustedReview({ gate, inspect: async () => ({ path: '/usr/bin/zenity', sha256: 'fixture' }),
      run: (_path, _args, { signal }) => new Promise(resolve => { signal.addEventListener('abort', () => { aborted = true; active = true; resolve(true); }, { once: true }); started(); }) });
    try {
      const result = dialogs[kind]({ proposal: {}, candidate: {}, description: {}, destination: {} }); await entered; active = false;
      assert.equal(await result, false, kind); assert.equal(aborted, true, kind);
    } finally { dialogs.dispose(); }
  }
});

test('a login event invalidates a review even if the session is active again', async () => {
  let invalidate, finish, stopped = false, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = { environment: {}, async assertCurrent() {}, async watchSession(callback) { invalidate = callback; return () => { stopped = true; }; } };
  const dialogs = await createLinuxTrustedReview({ gate, inspect: async () => ({ path: '/usr/bin/zenity', sha256: 'fixture' }),
    run: (_path, _args, { signal }) => new Promise(resolve => { finish = resolve; entered(); signal.addEventListener('abort', () => resolve(true), { once: true }); }) });
  try {
    const pending = dialogs.release({ destination: {}, description: {} }); await started;
    invalidate(); finish(true);
    assert.equal(await pending, false); assert.equal(stopped, true);
  } finally { dialogs.dispose(); }
});

test('a login event between the authority check and dialog launch prevents approval', async () => {
  let invalidate, inspections = 0, launched = false;
  const gate = { environment: {}, async assertCurrent() {}, async watchSession(callback) { invalidate = callback; return () => {}; } };
  const dialogs = await createLinuxTrustedReview({ gate, inspect: async () => { if (++inspections === 2) invalidate(); return { path: '/usr/bin/zenity', sha256: 'fixture' }; }, run: async () => { launched = true; return true; } });
  try { assert.equal(await dialogs.acquisition({ description: {} }), false); assert.equal(launched, false); } finally { dialogs.dispose(); }
});
