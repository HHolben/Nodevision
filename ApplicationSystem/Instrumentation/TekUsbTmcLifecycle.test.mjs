// Nodevision/ApplicationSystem/Instrumentation/TekUsbTmcLifecycle.test.mjs
// These tests verify synthetic USBTMC session ownership and uncertain cleanup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTekUsbTmcService } from './TekUsbTmcSession.mjs';
import { setup } from './test/TekUsbTmcFixture.mjs';

function allGrants(f) { return [f.grant('command', 'execute'), f.grant('inspection', 'read'), f.grant('acquisition', 'read')]; }

test('timed-out opening remains unconfirmed at service disposal and blocks another open', async () => {
  const f = setup(); let resolveOpen, closed = 0;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh();
    const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery,
      openEndpoint: () => new Promise(resolve => { resolveOpen = resolve; }), resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    await assert.rejects(manager.open({ binding, principal: f.principal, openTimeoutMs: 20 }), error => error.cleanupFailed === true);
    await assert.rejects(manager.open({ binding, principal: f.principal }), /cleanup is unconfirmed/);
    assert.deepEqual(await manager.dispose(), { cleanup: 'unknown' });
    resolveOpen({ read() {}, write() {}, async close() { closed++; } }); await new Promise(resolve => setImmediate(resolve)); assert.equal(closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('explicit failed session close is retained in the service cleanup result', async () => {
  const f = setup();
  try {
    allGrants(f); const [choice] = await f.discovery.refresh();
    const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery,
      openEndpoint: async () => ({ read() {}, write() {}, async close() { throw Error('injected close failure'); } }), resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const session = await manager.open({ binding, principal: f.principal });
    await assert.rejects(session.dispose(), error => error.cleanupFailed === true);
    await assert.rejects(manager.open({ binding, principal: f.principal }), /cleanup is unconfirmed/);
    assert.deepEqual(await manager.dispose(), { cleanup: 'unknown' });
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('automatic cleanup failure blocks reopening before the caller disposes the old session', async () => {
  const f = setup(); let terminate;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh(), terminated = new Promise(resolve => { terminate = resolve; });
    const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery,
      openEndpoint: async () => ({ terminated, read() {}, write() {}, async close() { throw Error('injected close failure'); } }), resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const session = await manager.open({ binding, principal: f.principal }); terminate(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.cleanupStatus, 'unknown');
    await assert.rejects(manager.open({ binding, principal: f.principal }), /cleanup is unconfirmed/);
    assert.deepEqual(await manager.dispose(), { cleanup: 'unknown' });
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('automatic cleanup in progress blocks another open until the old handle closes', async () => {
  const f = setup(); let terminate, finishClose;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh(), terminated = new Promise(resolve => { terminate = resolve; });
    const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery,
      openEndpoint: async () => ({ terminated, read() {}, write() {}, close: () => new Promise(resolve => { finishClose = resolve; }) }), resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const session = await manager.open({ binding, principal: f.principal }); terminate(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.cleanupStatus, 'pending'); await assert.rejects(manager.open({ binding, principal: f.principal }), /cleanup is still pending/);
    finishClose(); await session.dispose(); assert.deepEqual(await manager.dispose(), { cleanup: 'confirmed' });
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('service reserves the selected endpoint during opening and the active session', async () => {
  const f = setup(); let begin, finish, calls = 0;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh(), opening = new Promise(resolve => { begin = resolve; });
    const handle = () => ({ read() {}, write() {}, async close() {} });
    const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery,
      openEndpoint: async () => { calls++; if (calls === 1) { begin(); await new Promise(resolve => { finish = resolve; }); } return handle(); }, resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const first = manager.open({ binding, principal: f.principal }); await opening;
    await assert.rejects(manager.open({ binding, principal: f.principal }), /owned session/); finish();
    const session = await first; await assert.rejects(manager.open({ binding, principal: f.principal }), /owned session/);
    await session.dispose(); const next = await manager.open({ binding, principal: f.principal }); await next.dispose();
    assert.equal(calls, 2); assert.deepEqual(await manager.dispose(), { cleanup: 'confirmed' });
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

