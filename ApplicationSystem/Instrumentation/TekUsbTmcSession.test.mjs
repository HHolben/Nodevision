// Nodevision/ApplicationSystem/Instrumentation/TekUsbTmcSession.test.mjs
// These tests inject metadata and stream backends; no Linux USBTMC endpoint is opened.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from '../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { createTekUsbTmcService } from './TekUsbTmcSession.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';

const endpoint = Object.freeze({ name: 'usbtmc0', node: '/dev/usbtmc0', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, devicePath: '/sys/devices/fake', vendor: '0699', product: '039b', serial: 'FAKE' });
function setup() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin;
  const provider = service.trusted.registryAdmin.registerProvider({ id: 'instrument.tek-test', name: 'Fake physical candidate', interfaceVersion: '1.0', origins: ['physical'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: 'usbtmc', name: 'Fake endpoint', interfaceVersion: '1.0' });
  const identity = { providerId: 'instrument.tek-test', runtimeId: 'fake-physical' }, cap = 'acquisition.sampled-signal';
  const descriptor = { schemaVersion: '1.0', identity, name: 'Fake candidate', manufacturer: 'TEKTRONIX', model: 'DPO2004B', serialNumber: 'FAKE', origin: 'physical', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels: [{ id: 'ch1', direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: cap, support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: cap, status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] };
  const registered = provider.registerDevice('usbtmc', descriptor, state), owner = admin.createSession('Fake USBTMC'), principal = admin.createPrincipal(owner, 'Fake scope');
  const channelId = registered.channels.ch1, runtimeId = registered.runtimeId;
  const discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => endpoint });
  function grant(name, accessMode) {
    const request = service.consumer.permissions.request(principal, { target: 'device', runtimeId, channelId, capability: cap, operation: name, accessMode }, { duration: 'session' });
    return admin.decide(request, 'granted').ruleId;
  }
  return { service, admin, provider, principal, channelId, runtimeId, discovery, grant };
}
const text = new TextEncoder();
function fakeBackend() {
  const values = { '*IDN?': 'TEKTRONIX,DPO2004B,FAKE,1', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '1', 'DATA:SOURCE?': 'CH1',
    'WFMOUTPRE:NR_PT?': '4', 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB', 'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0',
    'WFMOUTPRE:XINCR?': '.000001', 'WFMOUTPRE:XZERO?': '-.000002', 'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.5', 'WFMOUTPRE:YOFF?': '1', 'WFMOUTPRE:YZERO?': '2', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN', 'CURVE?': new Uint8Array([35, 49, 52, 0, 1, 255, 128, 10]) };
  let remaining, closed = 0;
  return { get closed() { return closed; }, async open() { return { async write(bytes) { const command = new TextDecoder().decode(bytes).trim(); if (!(command in values)) throw Error('Unexpected command'); const value = values[command]; remaining = value instanceof Uint8Array ? value : text.encode(`${value}\n`); }, async read({ maxBytes }) { const count = Math.min(2, maxBytes, remaining.length), value = remaining.slice(0, count); remaining = remaining.slice(count); return value; }, async close() { closed++; } }; } };
}
async function open(f, backend, extra = {}) {
  const [choice] = await f.discovery.refresh();
  const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: id => id === f.runtimeId ? { serial: 'FAKE' } : null });
  const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
  return manager.open({ binding, principal: f.principal, ...extra });
}
function allGrants(f) { return [f.grant('command', 'execute'), f.grant('inspection', 'read'), f.grant('acquisition', 'read')]; }

test('DMS-reviewed fake endpoint drives the actual Tek reader and is query-only', async () => {
  const f = setup(), backend = fakeBackend();
  try {
    await assert.rejects(open(f, backend), /authorization/); allGrants(f);
    const session = await open(f, backend); await assert.rejects(session.request('CURVE?'), /identity must be verified/); const capture = await readTekDpo2004bWaveform(session, { channel: 'CH1' });
    assert.equal(capture.identity.model, 'DPO2004B'); assert.deepEqual([...capture.waveform.volts], [1.5, 2, 1, -62.5]); assert.equal(capture.waveform.calibration.xZero, -.000002);
    await assert.rejects(session.request('ACQUIRE:STATE'), /read-only/); await session.dispose(); assert.equal(session.cleanupStatus, 'closed'); assert.equal(backend.closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('revocation closes the fake endpoint and denied operations never open it', async () => {
  const f = setup(), backend = fakeBackend();
  try {
    const rules = allGrants(f), session = await open(f, backend); f.admin.revoke(rules[0]);
    await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'closed'); assert.equal(backend.closed, 1);
    await assert.rejects(session.request('*IDN?'), /authorization/);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('a rejected termination notification also closes an idle session', async () => {
  const f = setup(); let terminate, closed = 0;
  try {
    allGrants(f);
    const terminated = new Promise((resolve, reject) => { terminate = reject; });
    const backend = { async open() { return { terminated, async write() {}, async read() {}, async close() { closed++; } }; } };
    const session = await open(f, backend); terminate(Error('worker lost'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'closed'); assert.equal(closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('termination during connection prevents a session from being returned', async () => {
  const f = setup(); let closed = 0;
  try {
    allGrants(f);
    const backend = { async open() { return { terminated: Promise.resolve(), async write() {}, async read() {}, async close() { closed++; } }; } };
    await assert.rejects(open(f, backend), /cancelled|changed/);
    assert.equal(closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('termination with failed cleanup leaves the session closed and cleanup unknown', async () => {
  const f = setup(); let terminate;
  try {
    allGrants(f);
    const terminated = new Promise(resolve => { terminate = resolve; });
    const backend = { async open() { return { terminated, async write() {}, async read() {}, async close() { throw Error('cleanup failed'); } }; } };
    const session = await open(f, backend); terminate();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'unknown');
    await assert.rejects(session.dispose(), /cleanup could not be confirmed/);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('pending connection times out and a late fake handle is closed', async () => {
  const f = setup(); let resolveOpen, closed = 0;
  try {
    allGrants(f); const backend = { open: () => new Promise(resolve => { resolveOpen = resolve; }) };
    await assert.rejects(open(f, backend, { openTimeoutMs: 20 }), /cleanup is unconfirmed/);
    resolveOpen({ read() {}, write() {}, async close() { closed++; } }); await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('partial reads, disconnects and request timeouts fail closed with confirmed fake cleanup', async () => {
  for (const mode of ['disconnect', 'oversize', 'timeout']) {
    const f = setup(); let closed = 0;
    try {
      allGrants(f);
      const backend = { async open() { return { async write() {}, async read({ maxBytes }) {
        if (mode === 'disconnect') return new Uint8Array();
        if (mode === 'oversize') return new Uint8Array(maxBytes + 1);
        return new Promise(() => {});
      }, async close() { closed++; } }; } };
      const session = await open(f, backend);
      await assert.rejects(session.request('*IDN?', { timeout: 20, limit: 8 }));
      assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'closed'); assert.equal(closed, 1);
    } finally { f.discovery.dispose(); f.service.dispose(); }
  }
});


test('a replaced endpoint invalidates an existing binding before the next command', async () => {
  const f = setup(), backend = fakeBackend(); let current = { ...endpoint };
  f.discovery.dispose(); f.discovery = createLinuxUsbTmcDiscovery({ list: async () => ['usbtmc0'], inspect: async () => current });
  try {
    allGrants(f); const session = await open(f, backend); current = { ...current, nodeInode: 44 };
    await assert.rejects(session.request('*IDN?'), /changed/); assert.equal(session.cleanupStatus, 'closed'); assert.equal(backend.closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('cancelling a pending fake read and device disappearance close the endpoint', async () => {
  for (const action of ['cancel', 'disconnect']) {
    const f = setup(); let closed = 0, reading;
    const entered = new Promise(resolve => { reading = resolve; });
    try {
      allGrants(f);
      const backend = { async open() { return { async write() {}, async read({ signal }) { reading(); return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true })); }, async close() { closed++; } }; } };
      const session = await open(f, backend), controller = new AbortController(), request = session.request('*IDN?', { signal: controller.signal });
      await entered; if (action === 'cancel') controller.abort(); else f.provider.deregisterDevice(f.runtimeId);
      await assert.rejects(request); await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(session.state, 'closed'); assert.equal(session.cleanupStatus, 'closed'); assert.equal(closed, 1);
    } finally { f.discovery.dispose(); f.service.dispose(); }
  }
});

test('a backend that never confirms close reports unknown cleanup', async () => {
  const f = setup();
  try {
    allGrants(f);
    const backend = { async open() { return { async write() {}, async read() { return new Promise(() => {}); }, async close() { return new Promise(() => {}); } }; } };
    const session = await open(f, backend); await assert.rejects(session.request('*IDN?', { timeout: 20 }), /cleanup could not be confirmed/);
    assert.equal(session.cleanupStatus, 'unknown'); assert.equal(session.state, 'closed');
  } finally { f.discovery.dispose(); f.service.dispose(); }
});


test('a mismatched instrument serial is refused and fake transport is closed', async () => {
  const f = setup(); let closed = 0;
  try {
    allGrants(f);
    const backend = { async open() { let sent = false; return { async write() {}, async read() { if (sent) return new Uint8Array(); sent = true; return text.encode('TEKTRONIX,DPO2004B,OTHER,1\n'); }, async close() { closed++; } }; } };
    const session = await open(f, backend); await assert.rejects(session.request('*IDN?'), /identity does not match/); assert.equal(closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});
