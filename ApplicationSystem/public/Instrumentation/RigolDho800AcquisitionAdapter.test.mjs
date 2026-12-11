import test from 'node:test';
import assert from 'node:assert/strict';
import { createRigolDho800AcquisitionAdapter } from './RigolDho800AcquisitionAdapter.mjs';

const configuration = { sampleRate: 8000, maxFrames: 128, channelIds: ['ch1'], unit: 'V', mode: 'finite', encoding: 'float64', timing: { interval: 1 / 8000, origin: -.004 } };
const device = { adapterId: 'fake', descriptor: { identity: { providerId: 'sim', runtimeId: 'scope' }, origin: 'simulated', manufacturer: 'RIGOL TECHNOLOGIES', model: 'DHO814',
  channels: [{ id: 'ch1', direction: 'input', unit: 'V', capabilities: [{ id: 'acquisition.sampled-signal' }] }] } };
const build = service => createRigolDho800AcquisitionAdapter({ providerId: 'sim', adapterId: 'fake', runtimeId: 'scope', channelId: 'ch1', channel: 'CH1', model: 'DHO814', serial: 'FAKE', service, binding: {}, servicePrincipal: {}, expectedOrigin: 'simulated' });

test('cancelling a stalled simulated Rigol request allows confirmed cleanup without delivering samples', async () => {
  let closed = 0, started; const entered = new Promise(resolve => { started = resolve; });
  const bridge = build({ async open({ signal }) { return { async request() { started(); return new Promise((resolve, reject) => {
    if (signal.aborted) reject(Error('cancelled')); else signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true });
  }); }, async dispose() { closed++; }, get cleanupStatus() { return closed ? 'closed' : 'open'; }, get authorizationCurrent() { return true; } }; } });
  bridge.adapter.validate(configuration, device); const abort = new AbortController(); let batches = 0;
  const handle = await bridge.adapter.start({ config: configuration, signal: abort.signal, onBatch: () => { batches++; }, onComplete() {}, onError() {} });
  await entered; abort.abort(); await handle.stop(); await Promise.resolve();
  assert.equal(closed, 1); assert.equal(batches, 0); assert.throws(() => bridge.getCapture(), /No reviewed/);
});

test('Rigol adapter checks the reviewed source and treats an invalid service session conservatively', async () => {
  let disposed = 0; const bridge = build({ async open() { return { async dispose() { disposed++; } }; } });
  assert.throws(() => bridge.adapter.validate(configuration, { ...device, descriptor: { ...device.descriptor, origin: 'physical' } }), /does not match/);
  bridge.adapter.validate(configuration, device);
  await assert.rejects(bridge.adapter.start({ config: configuration, signal: new AbortController().signal, onBatch() {}, onComplete() {}, onError() {} }), error => error.cleanupFailed === true);
  assert.equal(disposed, 1);
});
