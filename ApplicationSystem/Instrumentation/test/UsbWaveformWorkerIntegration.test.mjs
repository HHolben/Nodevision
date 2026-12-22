// Full protected workflow with the production Python USBTMC FD worker. A local
// disposable Unix socket supplies the instrument bytes; no network or device opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, createConnection } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createSimulatedTekDpo2004b } from './SimulatedTekDpo2004b.mjs';
import { createLinuxUsbTmcFdBackend } from '../LinuxUsbTmcFdBackend.mjs';
import { createUsbWaveformSessions } from '../UsbWaveformSessions.mjs';

async function fixture() {
  const dir = await mkdtemp('/tmp/nodevision-tek-worker-');
  // 1000 points is a synthetic edge case, not a claim about nominal full-resolution records.
  const sim = createSimulatedTekDpo2004b({ frames: 500, start: 11, stop: 510, recordLength: 1000, interval: 4e-9, channel: 'CH2', transferEncoding: 'ASCII', responseHeaders: true, shape: 'square', period: 4, amplitude: 80, yMultiplier: .125, yOffset: 3, yZero: 1 });
  let companion, serial = 0;
  const makeOpener = options => async (endpoint, { signal }) => {
    // The simulated instrument backend handles the peer side, while the
    // protected session writes and reads through the real Python worker.
    const instrument = await sim.makeOpener(options)(endpoint, { signal });
    const server = createServer(), path = join(dir, `instrument-${serial++}.sock`);
    try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(path, resolve); }); }
    catch (error) { await instrument.close(); throw error; }
    const incoming = new Promise(resolve => server.once('connection', resolve)), peer = createConnection(path), socket = await incoming;
    socket.pause();
    const worker = createLinuxUsbTmcFdBackend({ fd: socket._handle.fd, allowTransferSetup: options.allowTransferSetup === true }); socket.destroy();
    let buffered = '', queue = Promise.resolve(), failure;
    peer.on('error', error => { failure = error; });
    peer.on('data', data => {
      buffered += data.toString('ascii');
      for (let newline; (newline = buffered.indexOf('\n')) >= 0;) {
        const command = buffered.slice(0, newline); buffered = buffered.slice(newline + 1);
        queue = queue.then(async () => {
          await instrument.write(new TextEncoder().encode(`${command}\n`), { signal });
          if (command.endsWith('?')) {
            for (;;) {
              const bytes = await instrument.read({ signal, maxBytes: 65536 });
              if (!bytes.length) break;
              peer.write(bytes);
            }
          }
        }).catch(error => { failure = error; peer.destroy(); });
      }
    });
    let closing;
    return { write: worker.write, read: worker.read, terminated: worker.terminated,
      close() { if (!closing) closing = (async () => { await worker.close(); peer.destroy(); await queue; await instrument.close(); await new Promise(resolve => server.close(resolve)); if (failure && !signal.aborted) throw failure; })(); return closing; } };
  };
  const sessions = createUsbWaveformSessions({ discovery: sim.discovery, makeOpener, timeoutMs: 10000,
    startOrigin: async args => { companion = args.companion; return { launchUrl: 'http://synthetic.invalid/', async close() {} }; } });
  const base = { id: `usbtmc-${sim.selectionId}`, instanceId: `usbtmc-discovery:${sim.selectionId}`, documentId: 'test.wav', documentRevision: 0 };
  async function create(operation, extra = {}) { const session = await sessions.create('owner', { ...base, operation, ...extra }); return { ...session, companion }; }
  return { sim, sessions, create, async dispose() { await sessions.dispose(); await rm(dir, { recursive: true, force: true }); } };
}

test('reviewed setup, inspection and calibrated acquisition travel through the real isolated FD worker', async () => {
  const f = await fixture();
  try {
    async function inspect() { const session = await f.create('inspect'); const result = await session.companion({ action: 'approve' }); assert.equal(result.ok, true, result.error); return f.sessions.status(session.id, 'owner').result; }
    const first = await inspect();
    const source = await f.create('configure', { inspectionId: first.inspectionId });
    const sourceResponse = await source.companion({ action: 'approve' }); assert.equal(sourceResponse.ok, true, sourceResponse.error);
    const second = await inspect();
    assert.equal(second.preflight.availableRecordLength, 1000);
    assert.equal(second.preflight.proposed.stop, 1000);
    const setup = await f.create('configure', { inspectionId: second.inspectionId });
    const setupResponse = await setup.companion({ action: 'approve' }); assert.equal(setupResponse.ok, true, setupResponse.error);
    assert.deepEqual(f.sim.commands.filter(command => !command.endsWith('?')), ['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 1000']);
    const inspected = await inspect();
    const inspectionId = inspected.inspectionId;
    const acquired = await f.create('acquire', { inspectionId }); assert.equal((await acquired.companion({ action: 'approve' })).ok, true);
    assert.ok(!f.sessions.status(acquired.id, 'owner').result);
    assert.equal((await acquired.companion({ action: 'release' })).ok, true);
    const result = f.sessions.status(acquired.id, 'owner').result;
    assert.equal(result.samples.length, 1000); assert.equal(result.metadata.xIncrement, 4e-9);
    assert.deepEqual(result.raw.slice(0, 4), [80, 80, -80, -80]);
    assert.deepEqual(result.samples.slice(0, 4), [10.625, 10.625, -9.375, -9.375]);
  } finally { await f.dispose(); }
  assert.equal(f.sim.opened, f.sim.closed);
});
