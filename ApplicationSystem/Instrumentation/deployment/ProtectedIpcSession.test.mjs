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
