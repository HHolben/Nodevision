// Nodevision/ApplicationSystem/Instrumentation/TekDpo2000bReader.test.mjs
// These tests use deterministic fake responses only; no instrument transport is opened.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { decodeTekDpo2000bWaveform } from './TekDpo2000bWaveform.mjs';
import { createCapturedVoltageAdapter } from './CapturedVoltageAdapter.mjs';
import { createTekWaveformDocument } from './TekWaveformDocument.mjs';
import { channelPhysical, channelRaw } from '../public/PanelInstances/Common/Waveform/Channel.mjs';
import { timeAt } from '../public/PanelInstances/Common/Waveform/Timing.mjs';
import { createSampledSignalSession } from '../public/DeviceManagement/SampledSignalSession.mjs';
import { createFakeTekReplies } from '../public/Instrumentation/FakeTekReplies.mjs';

const encoder = new TextEncoder();
const replies = () => ({ '*IDN?': 'TEKTRONIX,DPO2004B,FAKE123,1.0', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '7', 'DATA:SOURCE?': 'CH1',
  'WFMOUTPRE:NR_PT?': '4', 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB', 'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0', 'WFMOUTPRE:XINCR?': '.001', 'WFMOUTPRE:XZERO?': '-.002', 'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.5', 'WFMOUTPRE:YOFF?': '1', 'WFMOUTPRE:YZERO?': '2', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN',
  'CURVE?': new Uint8Array([35, 49, 52, 0, 1, 255, 128, 10]) });
function fixture(overrides = {}) {
  const data = { ...replies(), ...overrides }, commands = []; let closed = 0;
  const transport = createInstrumentTransport({ exchange: async (command, { maxBytes }) => {
    commands.push(command); if (!(command in data)) throw Error('Unexpected fake command');
    const raw = typeof data[command] === 'function' ? data[command]() : data[command];
    const response = raw instanceof Uint8Array ? raw : encoder.encode(`${raw}\n`);
    if (response.length > maxBytes) throw Error('Fake response exceeds transport limit'); return response;
  }, close: async () => { closed++; } });
  return { transport, commands, get closed() { return closed; } };
}

test('read-only fake DPO2004B transfer retains raw samples, calibrated volts and time', async () => {
  const fake = fixture({ '*IDN?': ':TEKTRONIX,DPO2004B,FAKE123,1.0' });
  const capture = await readTekDpo2004bWaveform(fake.transport, { channel: 'CH1' });
  const { identity, waveform } = capture;
  assert.equal(identity.model, 'DPO2004B'); assert.deepEqual([...waveform.raw], [0, 1, -1, -128]);
  assert.deepEqual([...waveform.volts], [1.5, 2, 1, -62.5]); assert.equal(waveform.calibration.xZero, -.002);
  assert.equal(waveform.calibration.xIncrement, .001); assert.equal(waveform.calibration.yMultiplier, .5);
  const document = createTekWaveformDocument(capture, { id: 'fake-capture' });
  assert.equal(channelRaw(document.channels[0], 2), -1); assert.equal(channelPhysical(document.channels[0], 2), 1);
  assert.equal(timeAt(document.channels[0].timing, 2), 0); assert.equal(document.provenance.instrument.model, 'DPO2004B');
  assert.ok(fake.commands.every(command => command.endsWith('?')), 'no instrument configuration command was sent');
  const adapter = createCapturedVoltageAdapter(waveform, { channelId: 'ch1' });
  const config = { sampleRate: 1000, maxFrames: 4, channelIds: ['ch1'], unit: 'V', mode: 'finite', encoding: 'float64' };
  adapter.validate(config, { descriptor: { origin: 'simulated' } });
  const token = {}, session = createSampledSignalSession({ config, adapter, authorize: () => [token], current: t => t === token, watch: () => () => {}, release() {} });
  await session.start(); await session.closed;
  const captured = session.takeResult(); assert.deepEqual([...captured.channels[0]], [...waveform.volts]);
  assert.equal(adapter.calibration.xZero, -.002); await fake.transport.dispose(); assert.equal(fake.closed, 1);
});

test('decoder handles 16-bit signed little-endian data and rejects malformed blocks', () => {
  const preamble = { points: 2, bytesPerPoint: 2, format: 'RI', byteOrder: 'LSB', xIncrement: .01, xZero: 1, yMultiplier: .1, yOffset: 0, yZero: 0, channel: 'CH2', xUnit: 's', yUnit: 'V', pointFormat: 'Y' };
  const block = new Uint8Array([35, 49, 52, 254, 255, 2, 0, 10]);
  assert.deepEqual([...decodeTekDpo2000bWaveform(block, preamble).raw], [-2, 2]);
  for (const bad of [new Uint8Array([35, 48, 0]), block.subarray(0, 5), new Uint8Array([35, 49, 57, 0])]) assert.throws(() => decodeTekDpo2000bWaveform(bad, preamble));
  assert.throws(() => decodeTekDpo2000bWaveform(block, { ...preamble, points: 4_000_001 }));
  assert.throws(() => decodeTekDpo2000bWaveform(block, { ...preamble, pointFormat: 'ENV' }));
  const fast = decodeTekDpo2000bWaveform(block, { ...preamble, xIncrement: 1e-9 });
  const fastAdapter = createCapturedVoltageAdapter(fast, { channelId: 'ch2' });
  assert.throws(() => fastAdapter.validate({ unit: 'V', mode: 'finite', encoding: 'float64', sampleRate: fast.sampleRate, maxFrames: 2, channelIds: ['ch2'] }, { descriptor: { origin: 'simulated' } }), /reviewed/);
  fastAdapter.validate({ unit: 'V', mode: 'finite', encoding: 'float64', sampleRate: fast.sampleRate, maxFrames: 2, channelIds: ['ch2'], timing: { interval: 1e-9, origin: 1 } }, { descriptor: { origin: 'simulated' } });
  const document = createTekWaveformDocument({ waveform: fast, identity: { manufacturer: 'Tektronix', model: 'DPO2004B', serial: 'fake', firmware: 'test' }, acquisitionCount: '1' }, { id: 'fast-fake' });
  assert.ok(Math.abs(document.channels[0].timing.rate - 1e9) < 1e-5);
});

test('reader rejects wrong identity, wrong source, running acquisition and unsupported formats', async () => {
  for (const overrides of [{ '*IDN?': 'OTHER,DPO2004B,0,0' }, { 'DATA:SOURCE?': 'CH2' }, { 'ACQUIRE:STATE?': '1' }, { 'WFMOUTPRE:PT_FMT?': 'ENV' }, { 'WFMOUTPRE:ENCDG?': 'ASC' }, { 'WFMOUTPRE:NR_PT?': '4000001' }, { 'WFMOUTPRE:XINCR?': '0' }]) {
    const fake = fixture(overrides); await assert.rejects(readTekDpo2004bWaveform(fake.transport, { channel: 'CH1' }));
    assert.ok(!fake.commands.includes('CURVE?')); await fake.transport.dispose();
  }
});

test('a changed acquisition during transfer is rejected', async () => {
  let count = 0; const fake = fixture({ 'ACQUIRE:NUMACQ?': () => ++count === 1 ? '7' : '8' });
  await assert.rejects(readTekDpo2004bWaveform(fake.transport, { channel: 'CH1' }), /changed during transfer/);
  await fake.transport.dispose();
});

test('CH1 preamble supplies the returned record length, timing and voltage calibration', async () => {
  // The DPO2000B can transfer more points than the native adapter's present
  // 100,000-point limit. This fake transfer exercises the decoder only: it does
  // not assert that the native acquisition pipeline can deliver this record.
  const data = createFakeTekReplies({ channel: 'CH1', sampleRate: 250000000, frames: 125000 });
  const fake = fixture({ ...data, 'WFMOUTPRE:YOFF?': '3', 'WFMOUTPRE:YZERO?': '0.25' });
  try {
    const { waveform } = await readTekDpo2004bWaveform(fake.transport, { channel: 'CH1' });
    assert.equal(waveform.frames, 125000);
    assert.equal(waveform.calibration.xIncrement, 4e-9);
    assert.equal(waveform.calibration.xZero, -.000125);
    assert.equal(waveform.calibration.yOffset, 3);
    assert.equal(waveform.calibration.yZero, .25);
    assert.equal(waveform.volts[0], (waveform.raw[0] - 3) * .01 + .25);
    assert.equal(waveform.volts[124999], (waveform.raw[124999] - 3) * .01 + .25);
    assert.ok(fake.commands.every(command => command.endsWith('?')));
  } finally { await fake.transport.dispose(); }
});

test('reader rejects a stopped acquisition whose state or selected source changes during transfer', async () => {
  for (const [query, changed] of [['ACQUIRE:STATE?', '1'], ['DATA:SOURCE?', 'CH2']]) {
    let count = 0;
    const initial = query === 'ACQUIRE:STATE?' ? '0' : 'CH1';
    const fake = fixture({ [query]: () => ++count === 1 ? initial : changed });
    try {
      await assert.rejects(readTekDpo2004bWaveform(fake.transport, { channel: 'CH1' }), /changed during transfer/);
      assert.ok(fake.commands.includes('CURVE?'));
      assert.ok(fake.commands.every(command => command.endsWith('?')));
    } finally { await fake.transport.dispose(); }
  }
});

test('timeouts, cancellation and disconnect close the injected transport', async () => {
  for (const kind of ['timeout', 'cancel', 'disconnect']) {
    let closed = 0;
    const transport = createInstrumentTransport({ exchange: (_command, { signal }) => kind === 'disconnect' ? Promise.reject(Error('Disconnected')) : new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('Aborted')), { once: true })), close: async () => { closed++; } }, { timeoutMs: 20 });
    const cancel = new AbortController(), pending = transport.request('*IDN?', { signal: cancel.signal });
    if (kind === 'cancel') cancel.abort();
    await assert.rejects(pending); assert.equal(transport.state, 'closed'); assert.equal(closed, 1);
    await assert.rejects(transport.request('*IDN?'), /unavailable/);
  }
});
