// Nodevision/ApplicationSystem/Instrumentation/TekUsbTmcSession.test.mjs
// These tests inject metadata and stream backends; no Linux USBTMC endpoint is opened.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { endpoint, setup } from './test/TekUsbTmcFixture.mjs';
import { createLinuxUsbTmcDiscovery } from './LinuxUsbTmcDiscovery.mjs';
import { createTekUsbTmcService } from './TekUsbTmcSession.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { createInstrumentationIpcFoundation } from './deployment/ProtectedIpcSession.mjs';
import { createTekUsbTmcAcquisitionAdapter } from './TekUsbTmcAcquisitionAdapter.mjs';
import { convertScopeForWav } from './ScopeWavConversion.mjs';
import { encodeWav } from '../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createProtectedRecordingStore } from './storage/ProtectedRecordingStore.mjs';
import { createWavRecordingDocument } from '../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createReviewedRecordingController } from '../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';

const text = new TextEncoder();
function fakeBackend() {
  const values = { '*IDN?': 'TEKTRONIX,DPO2004B,FAKE,1', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '1', 'DATA:SOURCE?': 'CH1',
    'WFMOUTPRE:NR_PT?': '4', 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB', 'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0',
    'WFMOUTPRE:XINCR?': '.000001', 'WFMOUTPRE:XZERO?': '-.000002', 'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.5', 'WFMOUTPRE:YOFF?': '1', 'WFMOUTPRE:YZERO?': '2', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN', 'CURVE?': new Uint8Array([35, 49, 52, 0, 1, 255, 128, 10]) };
  let remaining, closed = 0, opened = 0;
  return { get closed() { return closed; }, get opened() { return opened; }, async open() { opened++; return { async write(bytes) { const command = new TextDecoder().decode(bytes).trim(); if (!(command in values)) throw Error('Unexpected command'); const value = values[command]; remaining = value instanceof Uint8Array ? value : text.encode(`${value}\n`); }, async read({ maxBytes }) { const count = Math.min(2, maxBytes, remaining.length), value = remaining.slice(0, count); remaining = remaining.slice(count); return value; }, async close() { closed++; } }; } };
}
async function open(f, backend, extra = {}) {
  const [choice] = await f.discovery.refresh();
  const manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: id => id === f.runtimeId ? { serial: 'FAKE' } : null });
  const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
  return manager.open({ binding, principal: f.principal, ...extra });
}
function allGrants(f) { return [f.grant('command', 'execute'), f.grant('inspection', 'read'), f.grant('acquisition', 'read')]; }

test('trusted reviewed WAV controller uses the real Tek adapter with a fake USBTMC endpoint', async () => {
  const f = setup(), backend = fakeBackend(); let manager, controller, manifest;
  const doc = createWavRecordingDocument({ id: 'fake-scope.wav', bytes: encodeWav({ sampleRate: 1_000_000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  try {
    allGrants(f); const [choice] = await f.discovery.refresh();
    manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: () => ({ serial: 'FAKE' }) });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const bridge = createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH1', service: manager, binding, servicePrincipal: f.principal });
    const owner = f.admin.createSession('WAV editor test'), principal = f.admin.createPrincipal(owner, 'WAV editor');
    let done; const finished = new Promise(resolve => { done = resolve; });
    controller = createReviewedRecordingController(doc, { onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); }, onMetadata: value => { manifest = value; },
      provider: { prepare({ settings, frames, onUpdate, onSamples }) { return f.service.trusted.prepareAcquisitionReview({ principal, runtimeId: f.runtimeId, adapter: bridge.adapter, onUpdate, onSamples,
        configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'V', mode: 'finite', maxFrames: frames, encoding: 'float64', timing: settings.timing } }); },
        captureMetadata(session) { const result = bridge.getCapture(session); return { instrumentIdentity: result.identity, calibration: result.waveform.calibration }; } } });
    const settings = { sampleRate: 1_000_000, duration: 4 / 1_000_000, channels: 1, channelIds: [f.channelId], destination: 0, mode: 'append', startFrame: 0,
      unit: 'V', timing: { interval: .000001, origin: -.000002 }, unitsPerFullScale: 100, rateMode: 'preserve' };
    const description = controller.prepare(settings); assert.equal(description.device, 'Fake candidate'); assert.equal(backend.opened, 0);
    await controller.approve(); const result = await finished; assert.equal(result.state, 'review', result.reason); assert.equal(backend.closed, 1);
    assert.equal(manifest.sourceTimeOrigin, -.000002); assert.equal(manifest.calibration.yMultiplier, .5);
    controller.apply(); assert.equal(doc.format.frames, 4); assert.equal(doc.undo(), true); assert.equal(doc.redo(), true);
    let saved; await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; });
    assert.deepEqual(Array.from({ length: 4 }, (_, i) => new DataView(saved).getInt16(44 + 2 * i, true)), [492, 655, 328, -20480]);
  } finally { controller?.dispose(); doc.dispose(); await manager?.dispose(); f.discovery.dispose(); f.service.dispose(); }
});

test('DMS-reviewed fake endpoint drives the actual Tek reader and is query-only', async () => {
  const f = setup(), backend = fakeBackend();
  try {
    await assert.rejects(open(f, backend), /authorization/); allGrants(f);
    const session = await open(f, backend); await assert.rejects(session.request('CURVE?'), /identity must be verified/); const capture = await readTekDpo2004bWaveform(session, { channel: 'CH1' });
    assert.equal(capture.identity.model, 'DPO2004B'); assert.deepEqual([...capture.waveform.volts], [1.5, 2, 1, -62.5]); assert.equal(capture.waveform.calibration.xZero, -.000002);
    await assert.rejects(session.request('ACQUIRE:STATE'), /read-only/); await session.dispose(); assert.equal(session.cleanupStatus, 'closed'); assert.equal(backend.closed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('reviewed sampled-signal acquisition uses the authorized fake Tek service and preserves calibration', async () => {
  const f = setup(), backend = fakeBackend(); let manager;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh();
    manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: id => id === f.runtimeId ? { serial: 'FAKE' } : null });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    await assert.rejects(manager.open({ binding, principal: f.principal, expectedRuntimeId: f.runtimeId, expectedChannelId: 'ch2' }), /differs from the reviewed/);
    assert.throws(() => createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH2', service: manager, binding, servicePrincipal: f.principal }), /canonical channel/);
    const bridge = createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH1', service: manager, binding, servicePrincipal: f.principal });
    const owner = f.admin.createSession('Reviewed capture'), consumer = f.admin.createPrincipal(owner, 'Reviewed waveform consumer');
    const configuration = { sampleRate: 1_000_000, channelIds: [f.channelId], unit: 'V', mode: 'finite', maxFrames: 4, encoding: 'float64', timing: { interval: .000001, origin: -.000002 } };
    const review = f.service.trusted.prepareAcquisitionReview({ principal: consumer, runtimeId: f.runtimeId, configuration, adapter: bridge.adapter });
    assert.equal(backend.opened, 0); assert.throws(() => bridge.getCapture(), /No reviewed/);
    const session = review.decide('approve'); await session.start(); await session.closed;
    assert.equal(session.state, 'completed'); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
    assert.deepEqual([...session.takeResult().channels[0]], [1.5, 2, 1, -62.5]);
    const captured = bridge.getCapture(session); assert.deepEqual([...captured.waveform.raw], [0, 1, -1, -128]);
    assert.equal(captured.waveform.calibration.xZero, -.000002); assert.equal(captured.waveform.calibration.yMultiplier, .5);
    captured.waveform.raw[0] = 99; assert.equal(bridge.getCapture(session).waveform.raw[0], 0);
    const scopeCapture = bridge.getScopeCapture(session), wave = scopeCapture.waves[0];
    assert.equal(scopeCapture.identity.serial, 'FAKE'); assert.deepEqual([...scopeCapture.raw], [0, 1, -1, -128]);
    assert.equal(scopeCapture.calibration.yMultiplier, .5); assert.equal(scopeCapture.synchronization, undefined);
    const conversion = convertScopeForWav([wave], { unitsPerFullScale: 100, destinationRate: 1_000_000, rateMode: 'preserve' });
    assert.equal(conversion.metadata.sourceTimeOrigin, -.000002); assert.equal(conversion.metadata.sourceSampleInterval, .000001);
    const directory = await mkdtemp('/tmp/nv-tek-recording-');
    try {
      const store = await createProtectedRecordingStore({ directory }), id = store.createId(), bytes = encodeWav(conversion.recording);
      const saved = await store.save({ id, bytes, expected: null }), reopened = await store.load(id);
      assert.equal(reopened.diskRevision, saved.diskRevision); assert.deepEqual(new Uint8Array(reopened.bytes), new Uint8Array(bytes));
      const pcm = new DataView(reopened.bytes); assert.deepEqual(Array.from({ length: 4 }, (_, i) => pcm.getInt16(44 + 2 * i, true)), [492, 655, 328, -20480]);
      await assert.rejects(store.save({ id, bytes, expected: null }), { code: 'REVISION_CONFLICT' });
    } finally { await rm(directory, { recursive: true, force: true }); }
    assert.equal(backend.opened, 1); assert.equal(backend.closed, 1); f.admin.revoke(f.admin.inspect().find(rule => rule.scope.operation === 'command').id);
    assert.throws(() => bridge.getCapture(session), /No reviewed/); assert.throws(() => bridge.getScopeCapture(session), /No reviewed/); review.dispose();
  } finally { await manager?.dispose(); f.discovery.dispose(); f.service.dispose(); }
});

test('a fake Tek preamble differing from the approved timing is rejected before sample delivery', async () => {
  const f = setup(), backend = fakeBackend(); let manager;
  try {
    allGrants(f); const [choice] = await f.discovery.refresh();
    manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: id => id === f.runtimeId ? { serial: 'FAKE' } : null });
    const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
    const bridge = createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH1', service: manager, binding, servicePrincipal: f.principal });
    const owner = f.admin.createSession('Reviewed capture'), consumer = f.admin.createPrincipal(owner, 'Reviewed waveform consumer');
    const configuration = { sampleRate: 1_000_000, channelIds: [f.channelId], unit: 'V', mode: 'finite', maxFrames: 4, encoding: 'float64', timing: { interval: .000001, origin: -.000003 } };
    const review = f.service.trusted.prepareAcquisitionReview({ principal: consumer, runtimeId: f.runtimeId, configuration, adapter: bridge.adapter });
    const session = review.decide('approve'); await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.match(session.reason, /differs from the reviewed/); assert.equal(session.frames, 0);
    assert.throws(() => bridge.getCapture(), /No reviewed/); assert.equal(backend.closed, 1); review.dispose();
  } finally { await manager?.dispose(); f.discovery.dispose(); f.service.dispose(); }
});

test('reviewed Tek bridge cancels a stalled fake read and releases the endpoint', async () => {
  for (const action of ['cancel', 'revoke']) {
    const f = setup(); let manager, entered, closed = 0;
    const reading = new Promise(resolve => { entered = resolve; });
    const backend = { async open() { return { async write() {}, async read({ signal }) {
      entered(); return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(Error('cancelled'));
        signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true });
      });
    }, async close() { closed++; } }; } };
    try {
      const grants = allGrants(f), [choice] = await f.discovery.refresh();
      manager = createTekUsbTmcService({ registry: f.service.consumer, permissionAdmin: f.admin, discovery: f.discovery, openEndpoint: backend.open, resolveRegisteredIdentity: id => id === f.runtimeId ? { serial: 'FAKE' } : null });
      const binding = await manager.bind({ runtimeId: f.runtimeId, channelId: f.channelId, endpointId: choice.id });
      const bridge = createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH1', service: manager, binding, servicePrincipal: f.principal });
      const owner = f.admin.createSession('Reviewed capture'), consumer = f.admin.createPrincipal(owner, 'Reviewed waveform consumer');
      const configuration = { sampleRate: 1_000_000, channelIds: [f.channelId], unit: 'V', mode: 'finite', maxFrames: 4, encoding: 'float64', timing: { interval: .000001, origin: -.000002 } };
      const review = f.service.trusted.prepareAcquisitionReview({ principal: consumer, runtimeId: f.runtimeId, configuration, adapter: bridge.adapter });
      const session = review.decide('approve'); await session.start(); await reading;
      if (action === 'cancel') await session.cancel(); else { f.admin.revoke(grants[0]); await session.closed; }
      assert.equal(session.frames, 0); assert.equal(session.cleanupStatus, 'adapter-stop-completed'); assert.equal(closed, 1);
      assert.throws(() => bridge.getCapture(), /No reviewed/); review.dispose();
    } finally { await manager?.dispose(); f.discovery.dispose(); f.service.dispose(); }
  }
});

test('Tek bridge refuses malformed startup and reports invalid service cleanup conservatively', async () => {
  const f = setup(); let opens = 0, disposed = 0;
  try {
    const configuration = { sampleRate: 1_000_000, channelIds: [f.channelId], unit: 'V', mode: 'finite', maxFrames: 4, encoding: 'float64', timing: { interval: .000001, origin: -.000002 } };
    const build = () => createTekUsbTmcAcquisitionAdapter({ providerId: 'instrument.tek-test', adapterId: 'usbtmc', runtimeId: f.runtimeId, channelId: f.channelId, channel: 'CH1', binding: {}, servicePrincipal: f.principal,
      service: { async open() { opens++; return { async dispose() { disposed++; } }; } } });
    const invalidArguments = build(); invalidArguments.adapter.validate(configuration, f.service.consumer.get(f.runtimeId));
    await assert.rejects(invalidArguments.adapter.start({ config: configuration }), /cancellation and callbacks/); assert.equal(opens, 0);
    const invalidSession = build(); invalidSession.adapter.validate(configuration, f.service.consumer.get(f.runtimeId));
    await assert.rejects(invalidSession.adapter.start({ config: configuration, signal: new AbortController().signal, onBatch() {}, onComplete() {}, onError() {} }), error => error.cleanupFailed === true);
    assert.equal(opens, 1); assert.equal(disposed, 1);
  } finally { f.discovery.dispose(); f.service.dispose(); }
});

test('a session-owned fake Tek acquisition closes on IPC disconnect', async () => {
  const f = setup(), backend = fakeBackend(); let capture;
  const ipc = createInstrumentationIpcFoundation({ authenticatePeer: async peer => peer === 'fake-peer' ? f.principal : null,
    authorize: async ({ principal }) => principal === f.principal,
    handlers: { status: async ({ resourceScope, signal }) => {
      const session = await open(f, backend, { signal });
      resourceScope.adopt(() => session.dispose());
      capture = await readTekDpo2004bWaveform(session, { channel: 'CH1' });
      return { outcome: 'ok' };
    } } });
  try {
    allGrants(f);
    const session = await ipc.connect('fake-peer');
    const request = { version: 1, sessionId: session.sessionId, id: 'a'.repeat(32), sequence: 1, operation: 'status', args: {} };
    const result = JSON.parse(new TextDecoder().decode(await session.dispatch(text.encode(JSON.stringify(request)))));
    assert.deepEqual(Object.keys(result).sort(), ['id', 'outcome', 'sequence', 'sessionId', 'version']);
    assert.equal(result.outcome, 'ok'); assert.deepEqual([...capture.waveform.volts], [1.5, 2, 1, -62.5]);
    assert.equal(backend.closed, 0); assert.equal(await session.close(), true); assert.equal(backend.closed, 1);
  } finally { await ipc.shutdown(); f.discovery.dispose(); f.service.dispose(); }
});

test('IPC disconnect cancels a stalled fake Tek read and confirms worker cleanup', async () => {
  const f = setup(); let enteredRead, closed = 0;
  const reading = new Promise(resolve => { enteredRead = resolve; });
  const backend = { async open() { return { async write() {}, async read({ signal }) {
    enteredRead(); return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(Error('cancelled'));
      signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true });
    });
  }, async close() { closed++; } }; } };
  const ipc = createInstrumentationIpcFoundation({ authenticatePeer: async () => f.principal, authorize: async () => true,
    handlers: { status: async ({ resourceScope, signal }) => {
      const session = await open(f, backend, { signal }); resourceScope.adopt(() => session.dispose());
      await readTekDpo2004bWaveform(session, { channel: 'CH1', signal }); return { outcome: 'ok' };
    } } });
  try {
    allGrants(f); const session = await ipc.connect('fixture');
    const request = { version: 1, sessionId: session.sessionId, id: 'a'.repeat(32), sequence: 1, operation: 'status', args: {} };
    const pending = session.dispatch(text.encode(JSON.stringify(request))); await reading;
    const cleanup = session.close(); await assert.rejects(pending, /cancelled/);
    assert.equal(await cleanup, true); assert.equal(closed, 1); assert.equal(ipc.cleanupState, 'ready');
  } finally { await ipc.shutdown(); f.discovery.dispose(); f.service.dispose(); }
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
