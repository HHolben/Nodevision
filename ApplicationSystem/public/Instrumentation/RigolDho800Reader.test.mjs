import test from 'node:test';
import assert from 'node:assert/strict';
import { readRigolDho800Waveform } from './RigolDho800Reader.mjs';

function fixture(overrides = {}) {
  const replies = { '*IDN?': 'RIGOL TECHNOLOGIES,DHO814,FAKE,1.0', ':TRIG:STAT?': 'STOP', ':WAV:SOUR?': 'CHAN2', ':WAV:MODE?': 'NORM', ':WAV:FORM?': 'BYTE',
    ':WAV:PRE?': '0,0,4,1,0.000125,-0.001,0,0.5,2,128', ':WAV:DATA?': Uint8Array.from([35, 49, 52, 128, 130, 132, 134, 10]), ...overrides };
  const commands = [], encoder = new TextEncoder();
  return { commands, transport: { async request(command, { limit }) {
    commands.push(command); if (!(command in replies)) throw Error('Unexpected command');
    const item = typeof replies[command] === 'function' ? replies[command]() : replies[command];
    const value = item instanceof Uint8Array ? item : encoder.encode(`${item}\n`); if (value.length > limit) throw Error('response exceeds limit'); return value;
  } } };
}
const settings = { channel: 'CH2', model: 'DHO814', serial: 'FAKE' };

test('documented stopped BYTE capture retains raw codes, volts and timing', async () => {
  const f = fixture(), result = await readRigolDho800Waveform(f.transport, settings);
  assert.equal(result.identity.model, 'DHO814'); assert.deepEqual([...result.waveform.raw], [128, 130, 132, 134]);
  assert.deepEqual([...result.waveform.volts], [-1, 0, 1, 2]); assert.equal(result.waveform.calibration.xZero, -.001);
  assert.ok(f.commands.every(command => command.endsWith('?')));
});

test('wrong identity, running status, unsupported source/format and oversized or ambiguous preambles refuse data', async () => {
  for (const overrides of [{ '*IDN?': 'RIGOL TECHNOLOGIES,DHO804,FAKE,1.0' }, { ':TRIG:STAT?': 'RUN' }, { ':WAV:SOUR?': 'CHAN1' },
    { ':WAV:MODE?': 'RAW' }, { ':WAV:FORM?': 'WORD' }, { ':WAV:PRE?': '0,0,1001,1,.000125,0,0,.5,0,128' },
    { ':WAV:PRE?': '0,0,4,1,.000125,0,1,.5,0,128' }, { ':WAV:PRE?': '0,0,4,1,,0,0,.5,0,128' }]) {
    const f = fixture(overrides); await assert.rejects(readRigolDho800Waveform(f.transport, settings)); assert.ok(!f.commands.includes(':WAV:DATA?'));
  }
});

test('malformed blocks and state changes do not produce a capture', async () => {
  for (const data of [Uint8Array.from([35, 48, 10]), Uint8Array.from([35, 49, 52, 1, 2, 10]), Uint8Array.from([35, 49, 52, 1, 2, 3, 4, 13])]) {
    await assert.rejects(readRigolDho800Waveform(fixture({ ':WAV:DATA?': data }).transport, settings));
  }
  let calls = 0; const f = fixture({ ':TRIG:STAT?': () => ++calls === 1 ? 'STOP' : 'RUN' });
  await assert.rejects(readRigolDho800Waveform(f.transport, settings), /changed during transfer/);
  const disconnected = fixture({ ':WAV:DATA?': () => { throw Error('disconnected'); } });
  await assert.rejects(readRigolDho800Waveform(disconnected.transport, settings), /disconnected/);
});
