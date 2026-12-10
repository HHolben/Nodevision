// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.test.mjs
// Injected peers test the protocol foundation; no operating-system peer authentication is implied.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInstrumentationIpcFoundation, parseInstrumentationRequest } from './ProtectedIpcSession.mjs';
const bytes = value => new TextEncoder().encode(JSON.stringify(value));
const decode = value => JSON.parse(new TextDecoder().decode(value));
const request = (session, sequence, operation = 'status', args = {}, id = sequence.toString(16).padStart(32, '0')) => ({ version: 1, sessionId: session.sessionId, id, sequence, operation, args });
const principal = Object.freeze({ trusted: true });
function foundation(options = {}) { return createInstrumentationIpcFoundation({ authenticatePeer: async peer => peer === 'verified-peer' ? principal : null, authorize: async ({ principal: actual }) => actual === principal, ...options }); }

test('authenticated transport supplies principal; uninstalled operations cannot return samples', async () => {
  const ipc = foundation({ handlers: { status: async ({ principal: actual }) => { assert.equal(actual, principal); return { outcome: 'ok' }; } } });
  await assert.rejects(ipc.connect('forged-peer'), /authentication/);
  const session = await ipc.connect('verified-peer');
  assert.equal(decode(await session.dispatch(bytes(request(session, 1)))).outcome, 'ok');
  assert.equal(decode(await session.dispatch(bytes(request(session, 2, 'inventory')))).outcome, 'unavailable');
  ipc.shutdown(); assert.equal(session.closed, true); await assert.rejects(ipc.connect('verified-peer'), /stopped/);
});

test('strict schema rejects extra principal, paths, command, malformed and oversized messages', () => {
  const session = { sessionId: 'a'.repeat(48) }, valid = request(session, 1);
  for (const invalid of [{ ...valid, principal: 'root' }, { ...valid, args: { path: '/tmp/x' } }, { ...valid, operation: 'execute' }, { ...valid, operation: 'review-access', args: { requestId: 'b'.repeat(32), decision: 'maybe' } }]) assert.throws(() => parseInstrumentationRequest(bytes(invalid)));
  assert.throws(() => parseInstrumentationRequest(new Uint8Array(4097))); assert.throws(() => parseInstrumentationRequest(new Uint8Array([255])));
});

test('malformed messages close the authenticated session', async () => {
  const ipc = foundation(), session = await ipc.connect('verified-peer');
  await assert.rejects(session.dispatch(bytes({ ...request(session, 1), extra: 'forged' })), /envelope/);
  assert.equal(session.closed, true); assert.equal(await session.close(), true); await ipc.shutdown();
});

test('admission bounds simultaneous authenticating peers and live sessions', async () => {
  let finishAuthentication;
  const ipc = foundation({ maxSessions: 1, authenticatePeer: () => new Promise(resolve => { finishAuthentication = resolve; }) });
  const pending = ipc.connect('first'); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(ipc.connect('second'), /limit/);
  finishAuthentication(principal); const session = await pending;
  await assert.rejects(ipc.connect('third'), /limit/);
  await session.close(); await ipc.shutdown();
});

test('authentication timeout fails closed and shutdown cancels pending authentication', async () => {
  for (const mode of ['timeout', 'shutdown']) {
    let signal;
    const ipc = foundation({ timeoutMs: 20, authenticatePeer: (peer, current) => { signal = current; return new Promise(() => {}); } });
    const pending = ipc.connect('fixture'); await new Promise(resolve => setImmediate(resolve));
    if (mode === 'shutdown') await ipc.shutdown();
    await assert.rejects(pending, mode === 'timeout' ? /timed out/ : /stopped/);
    assert.equal(signal.aborted, true);
    if (mode === 'timeout') { assert.equal(ipc.cleanupState, 'unconfirmed'); await assert.rejects(ipc.connect('fixture'), /cleanup/); }
    await ipc.shutdown();
  }
});

test('authorization is checked on each operation and replay closes the session', async () => {
  let allowed = true, called = 0;
  const ipc = foundation({ authorize: async () => allowed, handlers: { status: async () => { called++; return { outcome: 'ok' }; } } });
  const session = await ipc.connect('verified-peer'), first = request(session, 1);
  assert.equal(decode(await session.dispatch(bytes(first))).outcome, 'ok'); allowed = false;
  assert.equal(decode(await session.dispatch(bytes(request(session, 2)))).outcome, 'denied'); assert.equal(called, 1);
  await assert.rejects(session.dispatch(bytes({ ...first, sequence: 3 })), /replay/); assert.equal(session.closed, true);
  ipc.shutdown();
});

test('timeout, shutdown and concurrent requests abort active work and close the session', async () => {
  for (const cause of ['timeout', 'shutdown', 'concurrent']) {
    let signal;
    const ipc = foundation({ timeoutMs: 20, handlers: { status: ({ signal: current }) => { signal = current; return new Promise(() => {}); } } });
    const session = await ipc.connect('verified-peer'), pending = session.dispatch(bytes(request(session, 1)));
    await new Promise(resolve => setTimeout(resolve, 1));
    if (cause === 'shutdown') ipc.shutdown();
    if (cause === 'concurrent') await assert.rejects(session.dispatch(bytes(request(session, 2))), /Concurrent/);
    await assert.rejects(pending, /cancelled or timed out/); assert.equal(signal.aborted, true); assert.equal(session.closed, true); ipc.shutdown();
  }
});

test('invalid handler response cannot leak captured data', async () => {
  const ipc = foundation({ handlers: { status: async () => ({ outcome: 'ok', samples: [1, 2] }) } });
  const session = await ipc.connect('verified-peer'); await assert.rejects(session.dispatch(bytes(request(session, 1))), /Invalid handler result/); assert.equal(session.closed, true); ipc.shutdown();
});

test('session-owned resources close exactly once on disconnect and explicit release', async () => {
  const calls = [];
  const ipc = foundation({ handlers: { status: async ({ resourceScope }) => {
    resourceScope.adopt(async () => { calls.push('disconnect'); });
    const lease = resourceScope.adopt(async () => { calls.push('released'); });
    await Promise.all([lease.release(), lease.release()]);
    return { outcome: 'ok' };
  } } });
  const session = await ipc.connect('verified-peer'); await session.dispatch(bytes(request(session, 1)));
  assert.deepEqual(calls, ['released']);
  assert.equal(await session.close(), true); assert.equal(await session.close(), true);
  assert.deepEqual(calls, ['released', 'disconnect']); assert.equal(ipc.cleanupState, 'ready');
  await ipc.shutdown();
});

test('disconnect blocks new peers while an in-flight opener settles and closes a late resource', async () => {
  let continueOpening, openingStarted, disposed = 0;
  const started = new Promise(resolve => { openingStarted = resolve; });
  const gate = new Promise(resolve => { continueOpening = resolve; });
  const ipc = foundation({ timeoutMs: 500, handlers: { status: async ({ resourceScope }) => {
    openingStarted(); await gate;
    resourceScope.adopt(async () => { disposed++; });
    return { outcome: 'ok' };
  } } });
  const session = await ipc.connect('verified-peer'), pending = session.dispatch(bytes(request(session, 1)));
  await started; const cleanup = session.close();
  await assert.rejects(pending, /cancelled/); assert.equal(ipc.cleanupState, 'cleaning');
  await assert.rejects(ipc.connect('verified-peer'), /cleanup/);
  continueOpening(); assert.equal(await cleanup, true); assert.equal(disposed, 1);
  const next = await ipc.connect('verified-peer'); await next.close(); await ipc.shutdown();
});

test('failed or stalled cleanup permanently denies new sessions', async () => {
  for (const mode of ['failed', 'stalled']) {
    const ipc = foundation({ timeoutMs: 20, handlers: { status: async ({ resourceScope }) => {
      resourceScope.adopt(mode === 'failed' ? async () => { throw Error('fixture close failed'); } : () => new Promise(() => {}));
      return { outcome: 'ok' };
    } } });
    const session = await ipc.connect('verified-peer'), other = await ipc.connect('verified-peer');
    await session.dispatch(bytes(request(session, 1)));
    assert.equal(await session.close(), false); assert.equal(ipc.cleanupState, 'unconfirmed');
    assert.equal(other.closed, true);
    await assert.rejects(ipc.connect('verified-peer'), /cleanup/); await ipc.shutdown();
  }
});

test('an over-limit resource is disposed and the session fails closed', async () => {
  let disposed = 0;
  const ipc = foundation({ handlers: { status: async ({ resourceScope }) => {
    for (let i = 0; i < 33; i++) resourceScope.adopt(async () => { disposed++; });
    return { outcome: 'ok' };
  } } });
  const session = await ipc.connect('verified-peer');
  await assert.rejects(session.dispatch(bytes(request(session, 1))), /resource limit/);
  assert.equal(await session.close(), true); assert.equal(disposed, 33); await ipc.shutdown();
});

test('detached resource adoption after cleanup faults the foundation and closes other sessions', async () => {
  let scope, disposed = 0;
  const ipc = foundation({ handlers: { status: async ({ resourceScope }) => { scope = resourceScope; return { outcome: 'ok' }; } } });
  const session = await ipc.connect('verified-peer'); await session.dispatch(bytes(request(session, 1)));
  assert.equal(await session.close(), true); const other = await ipc.connect('verified-peer');
  assert.throws(() => scope.adopt(async () => { disposed++; }), /session closed/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(disposed, 1); assert.equal(other.closed, true); assert.equal(ipc.cleanupState, 'unconfirmed');
  await assert.rejects(ipc.connect('verified-peer'), /cleanup/); await ipc.shutdown();
});
