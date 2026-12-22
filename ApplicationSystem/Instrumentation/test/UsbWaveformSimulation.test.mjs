// Exercise the real protected sessions and parser over a simulated USBTMC backend.
// No physical USB device is opened or queried by this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedTekDpo2004b } from './SimulatedTekDpo2004b.mjs';
import { createUsbWaveformSessions } from '../UsbWaveformSessions.mjs';

function fixture(options = {}) {
  const sim = createSimulatedTekDpo2004b({ frames: 100000, interval: 4e-9, xZero: -.0002, shape: 'square', period: 4, amplitude: 80, yMultiplier: .125, yOffset: 3, yZero: 1, ...options.sim });
  let companion;
  const sessions = createUsbWaveformSessions({ discovery: sim.discovery, makeOpener: sim.makeOpener,
    timeoutMs: options.timeoutMs ?? 5000,
    startOrigin: async ({ companion: review }) => { companion = review; return { launchUrl: 'http://synthetic.invalid/', close: async () => {} }; } });
  const destination = { id: `usbtmc-${sim.selectionId}`, instanceId: `usbtmc-discovery:${sim.selectionId}`, documentId: 'test.wav', documentRevision: 0 };
  async function create(operation, extra = {}) {
    const session = await sessions.create('owner', { ...destination, operation, ...extra });
    return { ...session, companion };
  }
  return { sim, sessions, destination, create };
}

async function inspect(f) {
  const opened = f.sim.opened;
  const inspection = await f.create('inspect');
  assert.equal(f.sim.opened, opened, 'proposal alone must not open the instrument');
  const review = await inspection.companion({ action: 'describe' });
  assert.ok(review);
  assert.equal((await inspection.companion({ action: 'approve' })).ok, true);
  return inspection;
}

test('approved transfer setup writes only the four reviewed settings and then supports inspection, acquisition and release', async () => {
  const f = fixture({ sim: { channel: 'CH2', transferEncoding: 'ASCII', start: 11, stop: 100010, recordLength: 200000 } });
  try {
    const initial = await inspect(f), initialId = f.sessions.status(initial.id, 'owner').result.inspectionId;
    const source = await f.create('configure', { inspectionId: initialId });
    assert.equal((await source.companion({ action: 'approve' })).ok, true);
    const sourceInspection = await inspect(f), sourceId = f.sessions.status(sourceInspection.id, 'owner').result.inspectionId;
    const setup = await f.create('configure', { inspectionId: sourceId });
    const description = await setup.companion({ action: 'describe' });
    assert.equal(description.operation, 'configure');
    assert.equal((await setup.companion({ action: 'approve' })).ok, true);
    const configured = f.sessions.status(setup.id, 'owner').result;
    assert.equal(configured.configured, true);
    assert.deepEqual(configured.previous, { source: 'CH1', encoding: 'ASCII', resolution: 'FULL', start: 11, stop: 100010 });
    assert.deepEqual(configured.current, { source: 'CH1', encoding: 'RIBINARY', resolution: 'FULL', start: 1, stop: 100000 });
    assert.deepEqual(f.sim.commands.filter(command => !command.endsWith('?')), ['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000']);
    const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
    const session = await f.create('acquire', { inspectionId });
    assert.equal((await session.companion({ action: 'approve' })).ok, true);
    assert.equal((await session.companion({ action: 'release' })).ok, true);
    const result = f.sessions.status(session.id, 'owner').result;
    assert.equal(result.samples.length, 100000); assert.equal(result.metadata.dataStart, 1); assert.equal(result.metadata.dataStop, 100000);
    assert.equal(result.metadata.channel, 'CH1');
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('denied transfer setup makes no writes, and a partial failure reports that settings may have changed', async () => {
  const denied = fixture({ sim: { channel: 'CH2' } });
  try {
    const inspection = await inspect(denied), inspectionId = denied.sessions.status(inspection.id, 'owner').result.inspectionId;
    const setup = await denied.create('configure', { inspectionId }); await setup.companion({ action: 'cancel' });
    assert.ok(denied.sim.commands.every(command => command.endsWith('?')));
  } finally { await denied.sessions.dispose(); }
  for (const failure of ['disconnect', 'unconfirmed']) {
    const f = fixture({ sim: { transferEncoding: 'ASCII', start: 11, stop: 100010, recordLength: 200000 } });
    try {
      const inspection = await inspect(f), inspectionId = f.sessions.status(inspection.id, 'owner').result.inspectionId;
      const setup = await f.create('configure', { inspectionId });
      if (failure === 'disconnect') f.sim.setFault('DATA:STOP 100000', 'disconnect');
      else f.sim.setFault('DATA:STOP 100000', { clampTo: 99999 });
      const response = await setup.companion({ action: 'approve' });
      assert.equal(response.ok, false, failure);
      assert.match(response.error, /not restored/i, failure);
      assert.equal(f.sessions.status(setup.id, 'owner').state, 'failed');
      const status = f.sessions.status(setup.id, 'owner');
      assert.match(status.error, /not restored/i);
      assert.match(status.diagnostics.stage, /stop/i);
      assert.deepEqual(status.diagnostics.completed, ['encoding', 'start']);
      assert.ok(f.sim.commands.includes('DATA:ENCDG RIBINARY'));
      if (failure === 'unconfirmed') { assert.equal(status.diagnostics.expected, 100000); assert.equal(status.diagnostics.actual, 99999); }
    } finally { await f.sessions.dispose(); }
    assert.equal(f.sim.opened, f.sim.closed);
  }
});

test('cancelling setup after a write warns that changes may remain', async () => {
  const f = fixture({ sim: { transferEncoding: 'ASCII', start: 11, stop: 100010, recordLength: 200000 } });
  try {
    const inspection = await inspect(f), inspectionId = f.sessions.status(inspection.id, 'owner').result.inspectionId;
    const setup = await f.create('configure', { inspectionId }); f.sim.setFault('DATA:START 1', 'timeout');
    const pending = setup.companion({ action: 'approve' });
    const deadline = Date.now() + 3000;
    while (!f.sim.commands.includes('DATA:START 1') && Date.now() < deadline) await new Promise(resolve => setImmediate(resolve));
    assert.ok(f.sim.commands.includes('DATA:ENCDG RIBINARY'));
    assert.ok(f.sim.commands.includes('DATA:START 1'));
    await setup.companion({ action: 'cancel' });
    assert.match((await pending).error, /settings may have changed|not restored/i);
    assert.match(f.sessions.status(setup.id, 'owner').error, /settings may have changed|not restored/i);
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('a rejected short-record stop setting reports the failing readback and permits a fresh review and two releases', async () => {
  // Short records are synthetic edge cases, not nominal acquisition-length claims.
  const f = fixture({ sim: { frames: 500, recordLength: 1000 } });
  try {
    const first = await inspect(f), firstId = f.sessions.status(first.id, 'owner').result.inspectionId;
    const failed = await f.create('configure', { inspectionId: firstId });
    f.sim.setFault('DATA:STOP 1000', 'reject');
    assert.equal((await failed.companion({ action: 'approve' })).ok, false);
    const status = f.sessions.status(failed.id, 'owner');
    assert.equal(status.diagnostics.stage, 'verifying stop');
    assert.equal(status.diagnostics.command, 'DATA:STOP?');
    assert.equal(status.diagnostics.expected, 1000);
    assert.equal(status.diagnostics.actual, 500);
    assert.deepEqual(status.diagnostics.completed, []);
    assert.equal(status.diagnostics.verified.stop, 500);
    assert.deepEqual(status.diagnostics.unknown, [], 'a rejected write has a known value when readback succeeds');
    assert.ok(!status.result);
    f.sim.setFault('DATA:STOP 1000', null);
    const next = await inspect(f), nextId = f.sessions.status(next.id, 'owner').result.inspectionId;
    const setup = await f.create('configure', { inspectionId: nextId });
    assert.equal((await setup.companion({ action: 'approve' })).ok, true);
    for (let index = 0; index < 2; index++) {
      const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
      const acquired = await f.create('acquire', { inspectionId });
      assert.equal((await acquired.companion({ action: 'approve' })).ok, true);
      assert.ok(!f.sessions.status(acquired.id, 'owner').result);
      assert.equal((await acquired.companion({ action: 'release' })).ok, true);
      const result = f.sessions.status(acquired.id, 'owner').result;
      assert.equal(result.samples.length, 1000);
      assert.deepEqual(result.raw.slice(0, 4), [80, 80, -80, -80]);
      assert.deepEqual(result.samples.slice(0, 4), [10.625, 10.625, -9.375, -9.375]);
    }
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('inspection and acquisition require separate trusted approval and release', async () => {
  const f = fixture();
  try {
    const inspection = await inspect(f);
    assert.ok(f.sim.commands.includes('*IDN?'));
    assert.ok(!f.sim.commands.includes('CURVE?'), 'inspection must not retrieve waveform samples');
    const inspectionId = f.sessions.status(inspection.id, 'owner').result.inspectionId;
    const acquired = await f.create('acquire', { inspectionId });
    assert.equal(f.sim.commands.includes('CURVE?'), false);
    assert.throws(() => f.sessions.status(acquired.id, 'other-owner'));
    assert.equal((await acquired.companion({ action: 'approve' })).ok, true);
    assert.ok(f.sim.commands.includes('CURVE?'));
    assert.ok(!f.sessions.status(acquired.id, 'owner').result, 'waveform must not reach the workspace before trusted release');
    assert.equal((await acquired.companion({ action: 'release' })).ok, true);
    const result = f.sessions.status(acquired.id, 'owner').result;
    assert.ok(result, 'release delivers the approved waveform');
    assert.equal(result.documentId, 'test.wav'); assert.equal(result.documentRevision, 0);
    assert.equal(result.identity.model, 'DPO2004B');
    assert.equal(result.samples.length, 100000); assert.equal(result.raw.length, 100000);
    assert.deepEqual(result.raw.slice(0, 4), [80, 80, -80, -80]);
    assert.deepEqual(result.samples.slice(0, 4), [10.625, 10.625, -9.375, -9.375]);
    assert.equal(result.metadata.xIncrement, 4e-9); assert.equal(result.metadata.xZero, -.0002);
    assert.ok(f.sim.commands.every(command => command.endsWith('?')), 'the workflow must never configure the scope');
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('an inspection cannot be reused for another owner or document revision', async () => {
  const f = fixture();
  try {
    const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
    await assert.rejects(f.sessions.create('intruder', { ...f.destination, operation: 'acquire', inspectionId }), /inspection/i);
    await assert.rejects(f.create('acquire', { documentRevision: 1, inspectionId }), /inspection/i);
    await assert.rejects(f.create('acquire', { documentId: 'other.wav', inspectionId }), /inspection/i);
    assert.equal(f.sim.commands.includes('CURVE?'), false);
    const session = await f.create('acquire', { inspectionId });
    await session.companion({ action: 'cancel' });
    assert.equal(f.sim.commands.includes('CURVE?'), false);
    await assert.rejects(f.create('acquire', { inspectionId }), /inspection/i);
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('changed instrument settings, malformed binary and device replacement cannot release waveform data', async () => {
  for (const fault of ['metadata', 'malformed', 'replacement', 'disconnect']) {
    const f = fixture();
    try {
      const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
      const session = await f.create('acquire', { inspectionId });
      if (fault === 'metadata') f.sim.configure({ yMultiplier: .25 });
      if (fault === 'malformed') f.sim.setFault('CURVE?', 'malformed');
      if (fault === 'replacement') f.sim.replace({ serial: 'DIFFERENT' });
      if (fault === 'disconnect') f.sim.disconnect();
      const response = await session.companion({ action: 'approve' });
      assert.equal(response.ok, false, fault);
      assert.equal(f.sessions.status(session.id, 'owner').state, 'failed', fault);
      assert.ok(!f.sessions.status(session.id, 'owner').result, fault);
      await assert.rejects(session.companion({ action: 'release' }));
    } finally { await f.sessions.dispose(); }
    assert.equal(f.sim.opened, f.sim.closed, fault);
  }
});

test('cancelling or timing out during waveform transfer closes the device and never releases samples', async () => {
  for (const mode of ['cancel', 'timeout']) {
    const f = fixture({ timeoutMs: 80 });
    try {
      const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
      const session = await f.create('acquire', { inspectionId });
      f.sim.setFault('CURVE?', 'timeout');
      const pending = session.companion({ action: 'approve' });
      if (mode === 'cancel') {
        while (!f.sim.commands.includes('CURVE?')) await new Promise(resolve => setImmediate(resolve));
        await session.companion({ action: 'cancel' });
      }
      assert.equal((await pending).ok, false, mode);
      assert.ok(!f.sessions.status(session.id, 'owner').result, mode);
      await assert.rejects(session.companion({ action: 'release' }));
    } finally { await f.sessions.dispose(); }
    assert.equal(f.sim.opened, f.sim.closed, mode);
  }
});

test('cancelling review does not open the instrument or release a result', async () => {
  const f = fixture();
  try {
    const session = await f.create('inspect');
    await session.companion({ action: 'cancel' });
    assert.equal(f.sim.opened, 0);
    assert.ok(!f.sessions.status(session.id, 'owner').result);
  } finally { await f.sessions.dispose(); }
});

test('inspection proposes a valid window instead of acquiring a transfer shorter than the native minimum', async () => {
  const f = fixture();
  try {
    f.sim.configure({ frames: 15 });
    const session = await f.create('inspect');
    const outcome = await session.companion({ action: 'approve' });
    assert.equal(outcome.ok, true);
    const result = f.sessions.status(session.id, 'owner').result;
    assert.equal(result.preflight.needsConfiguration, true);
    assert.equal(result.preflight.proposed.stop, 100000);
    await assert.rejects(f.create('acquire', { inspectionId: result.inspectionId }), /does not authorize/i);
    assert.ok(!f.sim.commands.includes('CURVE?'));
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('terminal session pruning permits more than eight operations without invalidating an existing inspection', async () => {
  const f = fixture();
  try {
    const inspected = await inspect(f), inspectionId = f.sessions.status(inspected.id, 'owner').result.inspectionId;
    for (let n = 0; n < 12; n++) {
      const next = await f.create('inspect');
      await next.companion({ action: 'cancel' });
      assert.equal(f.sessions.status(next.id, 'owner').state, 'cancelled');
    }
    const acquisition = await f.create('acquire', { inspectionId });
    assert.equal((await acquisition.companion({ action: 'approve' })).ok, true);
    assert.equal((await acquisition.companion({ action: 'release' })).ok, true);
    assert.equal(f.sessions.status(acquisition.id, 'owner').result.samples.length, 100000);
  } finally { await f.sessions.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});

test('noncooperative late open times out promptly and retains the device lock until cleanup', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 4 }), locks = new Set();
  let companion, finishOpen, writes = 0, closes = 0;
  const sessions = createUsbWaveformSessions({ discovery: sim.discovery, activeDevices: locks, timeoutMs: 30,
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic.invalid/', async close() {} }; },
    makeOpener: () => async () => new Promise(resolve => { finishOpen = () => resolve({ async write() { writes++; }, async read() { throw Error('No data expected.'); }, async close() { closes++; } }); }) });
  const body = { id: `usbtmc-${sim.selectionId}`, instanceId: `usbtmc-discovery:${sim.selectionId}`, operation: 'inspect', documentId: 'test.wav', documentRevision: 0 };
  try {
    const first = await sessions.create('owner', body), firstReview = companion, before = Date.now();
    const pending = firstReview({ action: 'approve' });
    const result = await pending;
    assert.ok(Date.now() - before < 1000); assert.equal(result.ok, false); assert.match(result.error, /timed out|cancelled/i);
    assert.equal(locks.has(sim.endpoint.deviceNumber), true); assert.equal(writes, 0);
    const second = await sessions.create('owner', body), secondReview = companion;
    assert.equal((await secondReview({ action: 'approve' })).ok, false);
    assert.match(sessions.status(second.id, 'owner').error, /busy|cleanup/i);
    finishOpen();
    const deadline = Date.now() + 1000;
    while (closes === 0 && Date.now() < deadline) await new Promise(resolve => setImmediate(resolve));
    assert.equal(closes, 1); assert.equal(writes, 0); assert.equal(locks.has(sim.endpoint.deviceNumber), false);
    assert.ok(!sessions.status(first.id, 'owner').result);
  } finally { await sessions.dispose(); }
});

test('timeout during delayed cleanup never resurrects inspection or acquisition results', async () => {
  for (const operation of ['inspect', 'acquire']) {
    const sim = createSimulatedTekDpo2004b({ frames: 16 }), activeDevices = new Set();
    let companion, delayClose = false, releaseClose, enteredClose;
    const closing = new Promise(resolve => { enteredClose = resolve; });
    const sessions = createUsbWaveformSessions({ discovery: sim.discovery, timeoutMs: 150, activeDevices,
      startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic.invalid/', async close() {} }; },
      makeOpener: options => async (...args) => {
        const channel = await sim.makeOpener(options)(...args);
        return { ...channel, async close() { if (delayClose) { enteredClose(); await new Promise(resolve => { releaseClose = resolve; }); } await channel.close(); } };
      } });
    const request = { id: `usbtmc-${sim.selectionId}`, instanceId: `usbtmc-discovery:${sim.selectionId}`, documentId: 'test.wav', documentRevision: 0 };
    try {
      let inspectionId;
      if (operation === 'acquire') {
        const inspection = await sessions.create('owner', { ...request, operation: 'inspect' });
        assert.equal((await companion({ action: 'approve' })).ok, true);
        inspectionId = sessions.status(inspection.id, 'owner').result.inspectionId;
      }
      const job = await sessions.create('owner', { ...request, operation, ...(inspectionId ? { inspectionId } : {}) }), review = companion;
      delayClose = true;
      const pending = review({ action: 'approve' });
      await closing;
      assert.equal((await pending).ok, false);
      assert.equal(sessions.status(job.id, 'owner').state, 'failed');
      assert.equal(activeDevices.has(sim.endpoint.deviceNumber), true);
      releaseClose();
      const deadline = Date.now() + 1000;
      while (activeDevices.has(sim.endpoint.deviceNumber) && Date.now() < deadline) await new Promise(resolve => setImmediate(resolve));
      assert.equal(activeDevices.has(sim.endpoint.deviceNumber), false);
      assert.equal(sessions.status(job.id, 'owner').state, 'failed');
      assert.ok(!sessions.status(job.id, 'owner').result);
      await assert.rejects(review({ action: 'release' }));
    } finally { releaseClose?.(); await sessions.dispose(); }
    assert.equal(sim.opened, sim.closed);
  }
});
