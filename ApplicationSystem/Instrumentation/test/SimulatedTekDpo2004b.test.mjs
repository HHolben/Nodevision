import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedTekDpo2004b } from './SimulatedTekDpo2004b.mjs';
import { createFramedInstrumentExchange } from '../FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from '../InstrumentTransport.mjs';
import { readTekDpo2004bWaveform } from '../TekDpo2000bReader.mjs';

async function open(sim, { timeoutMs = 1000 } = {}) {
  const controller = new AbortController();
  const opener = sim.makeOpener({ discovery: sim.discovery, endpointId: 'simulated-selection', authorize: () => true });
  const backend = await opener(sim.endpoint, { signal: controller.signal });
  return createInstrumentTransport(createFramedInstrumentExchange(backend), { timeoutMs });
}

test('100,000-point binary transfer follows production reader and independently calibrated time and voltage', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 100000, interval: 4e-9, xZero: -.0002, shape: 'sine', period: 4, amplitude: 80, yMultiplier: .125, yOffset: 3, yZero: 1 });
  const transport = await open(sim);
  try {
    const capture = await readTekDpo2004bWaveform(transport, { channel: 'CH1' });
    assert.deepEqual(capture.identity, { manufacturer: 'TEKTRONIX', model: 'DPO2004B', serial: 'SIMULATED', firmware: 'SIM-1.0' });
    assert.equal(capture.waveform.frames, 100000);
    assert.deepEqual([...capture.waveform.raw.slice(0, 4)], [0, 80, 0, -80]);
    assert.deepEqual([...capture.waveform.volts.slice(0, 4)], [.625, 10.625, .625, -9.375]);
    assert.equal(capture.waveform.calibration.xIncrement, 4e-9);
    assert.equal(capture.waveform.calibration.xZero + 99999 * capture.waveform.calibration.xIncrement, -.0002 + 99999 * 4e-9);
    assert.equal(capture.waveform.raw[99999], -80);
    assert.ok(sim.commands.every(command => command.endsWith('?')));
  } finally { await transport.dispose(); }
  assert.equal(sim.opened, 1); assert.equal(sim.closed, 1);
});

test('sine, square, triangle and DC fixtures retain ordering for 8-bit and 16-bit formats', async () => {
  for (const [shape, expected] of [['sine', [0, 80, 0, -80]], ['square', [80, 80, -80, -80]], ['triangle', [0, 80, 0, -80]], ['dc', [0, 0, 0, 0]]]) {
    const sim = createSimulatedTekDpo2004b({ frames: 4, shape, period: 4, amplitude: 80, bytesPerPoint: 2, byteOrder: 'LSB' });
    const transport = await open(sim);
    try { const { waveform } = await readTekDpo2004bWaveform(transport, { channel: 'CH1' }); assert.deepEqual([...waveform.raw], expected); }
    finally { await transport.dispose(); }
    assert.equal(sim.closed, sim.opened);
  }
});

test('configurable metadata and protocol faults are bounded; disconnect and reconnect require a fresh open', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 4, start: 11, stop: 14, recordLength: 100 });
  let transport = await open(sim);
  try {
    assert.equal(new TextDecoder().decode(await transport.request('DATA:START?', { limit: 128 })).trim(), '11');
    assert.equal(new TextDecoder().decode(await transport.request('DATA:STOP?', { limit: 128 })).trim(), '14');
    assert.equal(new TextDecoder().decode(await transport.request('WFMOUTPRE:RECORDLENGTH?', { limit: 128 })).trim(), '100');
    sim.disconnect(); await assert.rejects(transport.request('*IDN?', { limit: 128 }), /disconnected/);
    sim.reconnect(); await assert.rejects(transport.request('*IDN?', { limit: 128 }), /unavailable/);
  } finally { await transport.dispose(); }
  transport = await open(sim);
  try { assert.match(new TextDecoder().decode(await transport.request('*IDN?', { limit: 128 })), /DPO2004B/); }
  finally { await transport.dispose(); }
  sim.setFault('CURVE?', 'malformed'); transport = await open(sim);
  try { await assert.rejects(readTekDpo2004bWaveform(transport, { channel: 'CH1' }), /waveform block|disconnected|response/); }
  finally { await transport.dispose(); }
  sim.setFault('CURVE?', null); sim.setFault('*IDN?', 'timeout'); transport = await open(sim, { timeoutMs: 20 });
  try { await assert.rejects(transport.request('*IDN?', { limit: 128 }), /timed out/); }
  finally { await transport.dispose(); }
  assert.equal(sim.closed, sim.opened);
});

test('replacement invalidates a live descriptor and a new identity is observable only on a fresh open', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 4 }); let transport = await open(sim);
  sim.replace({ serial: 'SIMULATED-OTHER' });
  try { await assert.rejects(transport.request('*IDN?', { limit: 128 }), /disconnected/); }
  finally { await transport.dispose(); }
  transport = await open(sim);
  try { assert.match(new TextDecoder().decode(await transport.request('*IDN?', { limit: 128 })), /SIMULATED-OTHER/); }
  finally { await transport.dispose(); }
  assert.equal(sim.closed, sim.opened);
});

test('authorization denial never opens a device and cancellation closes an active session', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 4 });
  const denied = sim.makeOpener({ discovery: sim.discovery, endpointId: 'simulated-selection', authorize: () => false });
  await assert.rejects(denied(sim.endpoint), /authorization ended/);
  assert.equal(sim.opened, 0);
  sim.setFault('*IDN?', 'timeout');
  const transport = await open(sim), controller = new AbortController();
  const pending = transport.request('*IDN?', { signal: controller.signal, limit: 128 });
  controller.abort();
  try { await assert.rejects(pending, /cancelled/); }
  finally { await transport.dispose(); }
  assert.equal(sim.closed, sim.opened);
});
