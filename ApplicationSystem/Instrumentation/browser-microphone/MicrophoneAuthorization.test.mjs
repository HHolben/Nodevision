// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAuthorization.test.mjs
// These tests cover isolated authorization decisions and cancellation without a browser microphone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMicrophoneAuthorization } from './MicrophoneAuthorization.mjs';

function fixture() {
  let count = 0, authorization = async () => ({ status: 'platform-granted' });
  const revoked = [], disposed = [], changes = [], providers = [];
  const admin = { createPrincipal: () => ({ id: ++count }), disposePrincipal: item => disposed.push(item),
    decide: () => ({ ruleId: 'one-use' }), revoke: id => revoked.push(id) };
  const service = { consumer: { permissions: { request: () => ({}) } }, trusted: { permissionAdmin: admin, authorizeMedia: () => authorization() } };
  const createProvider = async options => { let listener; const result = { options, disposed: false, dispose() { this.disposed = true; }, subscribeInvalidation(fn) { listener = fn; return () => { listener = null; }; }, invalidate() { listener?.(); } }; providers.push(result); return result; };
  const recorder = createMicrophoneAuthorization({ service, owner: {}, onChange: change => changes.push(change), createProvider });
  return { recorder, revoked, disposed, changes, providers, setAuthorization: fn => { authorization = fn; } };
}
const click = { isTrusted: true };

test('browser permission and explicit exact selection are separate decisions', async () => {
  const f = fixture();
  try {
    await assert.rejects(f.recorder.authorizeDiscovery({ isTrusted: false }), /direct user action/);
    await assert.rejects(f.recorder.select(click, 'microphone-1', 1), /Authorize browser/);
    assert.equal((await f.recorder.authorizeDiscovery(click)).status, 'platform-granted');
    assert.equal(f.recorder.state, 'selection-required'); assert.equal(f.recorder.provider, undefined);
    await f.recorder.select(click, 'microphone-1', 2);
    assert.equal(f.recorder.state, 'authorized'); assert.equal(f.recorder.selected.runtimeId, 'microphone-1');
    assert.equal(f.providers[0].options.runtimeId, 'microphone-1');
    await f.recorder.select(click, 'microphone-2', 1); assert.equal(f.providers[0].disposed, true);
    f.recorder.cancel(click); assert.equal(f.providers[1].disposed, true); assert.equal(f.recorder.state, 'discovery-required');
  } finally { f.recorder.dispose(); }
});

test('denial and cancellation do not enroll a microphone', async () => {
  const f = fixture();
  try {
    f.setAuthorization(async () => ({ status: 'permission-denied' }));
    assert.equal((await f.recorder.authorizeDiscovery(click)).status, 'permission-denied');
    assert.equal(f.recorder.state, 'discovery-required'); assert.equal(f.recorder.provider, undefined);
    let finish; f.setAuthorization(() => new Promise(resolve => { finish = resolve; }));
    const waiting = f.recorder.authorizeDiscovery(click); assert.equal(f.recorder.state, 'waiting-permission');
    f.recorder.cancel(click); assert.deepEqual(f.revoked, ['one-use']);
    finish({ status: 'platform-granted' }); assert.equal((await waiting).status, 'invalidated');
    assert.equal(f.recorder.state, 'discovery-required'); assert.equal(f.recorder.provider, undefined);
  } finally { f.recorder.dispose(); }
});

test('invalid microphone identity leaves selection required', async () => {
  const f = fixture();
  try {
    await f.recorder.authorizeDiscovery(click);
    await assert.rejects(f.recorder.select(click, '', 1), /specific microphone/);
    assert.equal(f.recorder.state, 'selection-required');
  } finally { f.recorder.dispose(); }
});

test('disconnect or changing the selection revokes the bound provider', async () => {
  const f = fixture();
  try {
    await f.recorder.authorizeDiscovery(click); await f.recorder.select(click, 'microphone-1', 1);
    f.providers[0].invalidate(); assert.equal(f.providers[0].disposed, true); assert.equal(f.recorder.state, 'discovery-required');
    assert.match(f.changes.at(-1).reason, /disconnected/);
    await f.recorder.authorizeDiscovery(click); await f.recorder.select(click, 'microphone-2', 1); f.recorder.resetSelection();
    assert.equal(f.providers[1].disposed, true); assert.equal(f.recorder.selected, undefined);
  } finally { f.recorder.dispose(); }
});
