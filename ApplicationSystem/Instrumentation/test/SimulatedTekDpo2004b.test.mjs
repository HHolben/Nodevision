import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedTekDpo2004b } from './SimulatedTekDpo2004b.mjs';
import { createFramedInstrumentExchange } from '../FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from '../InstrumentTransport.mjs';
import { readTekDpo2004bWaveform } from '../TekDpo2000bReader.mjs';
import { inspectTekWaveform } from '../../public/Instrumentation/TekWaveformInspection.mjs';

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

test('simulator models header modes, bounded reads, and variable record/window lengths', async () => {
  // Short records are synthetic robustness cases, not claims about nominal DPO2004B acquisition lengths.
  for (const recordLength of [1000, 10000, 50000, 100000, 125000, 1000000, 1250000]) {
    const frames = Math.min(recordLength, 100000);
    const sim = createSimulatedTekDpo2004b({ frames, recordLength, responseHeaders: true, maxReadChunk: 3 });
    const transport = await open(sim);
    try {
      const query = async command => new TextDecoder().decode(await transport.request(command, { limit: 128 })).trim();
      assert.equal(await query('*IDN?'), 'TEKTRONIX,DPO2004B,SIMULATED,SIM-1.0');
      assert.equal(await query('WFMOUTPRE:RECORDLENGTH?'), `:WFMOUTPRE:RECORDLENGTH ${recordLength}`);
      assert.equal(await query('WFMOUTPRE:NR_PT?'), `:WFMOUTPRE:NR_PT ${frames}`);
      assert.equal(await query('SELECT:CH1?'), ':SELECT:CH1 1');
      assert.equal(await query('*OPC?'), '1');
    } finally { await transport.dispose(); }
    assert.equal(sim.opened, sim.closed);
  }
});

test('reduced-resolution state is visible through the fixed data-resolution query', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 800, resolution: 'REDUCED' });
  const transport = await open(sim);
  try { assert.equal(new TextDecoder().decode(await transport.request('DATA:RESOLUTION?', { limit: 128 })).trim(), 'REDUCED'); }
  finally { await transport.dispose(); }
});

test('the simulated instrument can reject a write or clamp a setting despite successful transport', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 1000, recordLength: 1000, channel: 'CH2' });
  const backend = await sim.makeOpener({ allowTransferSetup: true })(sim.endpoint, {});
  const signal = new AbortController().signal;
  const write = command => backend.write(new TextEncoder().encode(`${command}\n`), { signal });
  const query = async command => { await write(command); return new TextDecoder().decode(await backend.read({ signal, maxBytes: 128 })).trim(); };
  try {
    sim.setFault('DATA:SOURCE CH1', 'reject');
    await write('DATA:SOURCE CH1');
    assert.equal(await query('DATA:SOURCE?'), 'CH2');
    sim.setFault('DATA:SOURCE CH1', null);
    await write('DATA:SOURCE CH1');
    assert.equal(await query('DATA:SOURCE?'), 'CH1');
    sim.setFault('DATA:STOP 1000', { clampTo: 800 });
    await write('DATA:STOP 1000');
    assert.equal(await query('DATA:STOP?'), '800');
    assert.equal(await query('WFMOUTPRE:NR_PT?'), '800');
  } finally { await backend.close(); }
  assert.equal(sim.opened, sim.closed);
});

test('truncated or incorrectly declared binary blocks never become waveforms', async () => {
  for (const fault of ['truncated', 'incorrect-length']) {
    const sim = createSimulatedTekDpo2004b({ frames: 32, maxReadChunk: 7 });
    sim.setFault('CURVE?', fault);
    const transport = await open(sim);
    try { await assert.rejects(readTekDpo2004bWaveform(transport, { channel: 'CH1' }), /disconnect|length|response|block/i, fault); }
    finally { await transport.dispose(); }
    assert.equal(sim.opened, sim.closed);
  }
});

test('production preflight reads real framed simulator responses and bounds the proposed window', async () => {
  // Short records are synthetic edge cases; normal full-resolution acquisition lengths are model-dependent.
  for (const recordLength of [1000, 10000, 50000, 100000, 125000, 1000000, 1250000]) {
    const frames = Math.min(recordLength, 100000);
    const sim = createSimulatedTekDpo2004b({ frames, recordLength, responseHeaders: true, maxReadChunk: 5 });
    const transport = await open(sim);
    try {
      const inspected = await inspectTekWaveform(transport);
      assert.equal(inspected.preflight.availableRecordLength, recordLength);
      assert.equal(inspected.preflight.proposed.stop, frames);
      assert.equal(inspected.preflight.partial, recordLength > frames);
      assert.equal(inspected.preflight.needsConfiguration, false);
      assert.equal(inspected.metadata.points, frames);
      assert.ok(!sim.commands.includes('CURVE?'));
    } finally { await transport.dispose(); }
    assert.equal(sim.opened, sim.closed);
  }
});

test('production preflight refuses a running scope or disabled CH1 without writing or fetching waveform data', async () => {
  for (const options of [{ state: '1' }, { channel1Displayed: false }]) {
    const sim = createSimulatedTekDpo2004b({ frames: 1000, ...options });
    const transport = await open(sim);
    try { await assert.rejects(inspectTekWaveform(transport), /running|CH1 is not displayed/i); }
    finally { await transport.dispose(); }
    assert.ok(sim.commands.every(command => command.endsWith('?')));
    assert.ok(!sim.commands.includes('CURVE?'));
    assert.equal(sim.opened, sim.closed);
  }
});

test('preflight rejects unavailable or envelope-only waveform composition before CURVE?', async () => {
  for (const options of [
    { composition: 'COMPOSITE_ENV', availableComposition: 'COMPOSITE_YT,COMPOSITE_ENV' },
    { composition: 'SINGULAR_YT', availableComposition: 'COMPOSITE_YT' }
  ]) {
    const sim = createSimulatedTekDpo2004b({ frames: 1000, ...options });
    const transport = await open(sim);
    try { await assert.rejects(inspectTekWaveform(transport), /composition.*unavailable|composition.*not a single/i); }
    finally { await transport.dispose(); }
    assert.ok(!sim.commands.includes('CURVE?'));
    assert.equal(sim.opened, sim.closed);
  }
});

test('full and abbreviated response headers preserve calibrated binary samples for both supported widths', async () => {
  for (const abbreviatedHeaders of [false, true]) for (const bytesPerPoint of [1, 2]) {
    const sim = createSimulatedTekDpo2004b({ frames: 1000, responseHeaders: true, abbreviatedHeaders, maxReadChunk: 11,
      bytesPerPoint, shape: 'triangle', period: 4, amplitude: 80, interval: 1e-8, xZero: -.00001,
      yMultiplier: .25, yOffset: -2, yZero: -3 });
    const transport = await open(sim);
    try {
      const inspection = await inspectTekWaveform(transport);
      const block = await transport.request('CURVE?');
      const prefix = new TextDecoder().decode(block.subarray(0, abbreviatedHeaders ? 6 : 7));
      assert.equal(prefix, abbreviatedHeaders ? ':CURV ' : ':CURVE ');
      const capture = await readTekDpo2004bWaveform(transport, { channel: 'CH1', expectedInspection: inspection });
      assert.deepEqual([...capture.waveform.raw.slice(0, 4)], [0, 80, 0, -80]);
      assert.deepEqual([...capture.waveform.volts.slice(0, 4)], [-2.5, 17.5, -2.5, -22.5]);
      assert.equal(capture.waveform.calibration.xIncrement, 1e-8);
      assert.equal(capture.waveform.calibration.xZero, -.00001);
    } finally { await transport.dispose(); }
    assert.equal(sim.opened, sim.closed);
  }
});
