import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedTekAfg3102Transport } from '../SimulatedTekAfg3102Transport.mjs';
import { createFramedInstrumentExchange } from '../FramedInstrumentExchange.mjs';
import { encodeAfg3102Waveform } from '../../public/Instrumentation/TekAfg3102Waveform.mjs';

const enc = new TextEncoder(), dec = new TextDecoder();
test('stateful AFG stream preserves shared edit memory and independent output states', async () => {
  const sim = createSimulatedTekAfg3102Transport(), channel = sim.open(), ex = createFramedInstrumentExchange(channel), signal = new AbortController().signal;
  const query = async command => dec.decode(await ex.exchange(command, { signal, maxBytes:1024 }));
  const write = command => channel.write(enc.encode(`${command}\n`), { signal });
  try {
    assert.match(await query('*IDN?'), /TEKTRONIX,AFG3102/);
    const waveform = encodeAfg3102Waveform(new Float64Array([-1, 0, 1, .5]));
    const prefix = enc.encode('TRACE:DATA EMEMORY,'), payload = new Uint8Array(prefix.length + waveform.length + 1); payload.set(prefix); payload.set(waveform,prefix.length); payload[payload.length-1]=10;
    await channel.write(payload,{signal}); assert.deepEqual(await ex.exchange('TRACE:DATA? EMEMORY',{signal,maxBytes:1024}), new Uint8Array([...waveform,10]));
    await write('SOUR1:FUNC EMEMORY'); await write('SOUR1:VOLT 2'); await write('SOUR1:VOLT:OFFS 0.5'); await write('SOUR1:FREQ 25'); await write('OUTP1:STAT ON');
    assert.equal(await query('OUTP1:STAT?'),'1\n'); assert.equal(await query('OUTP2:STAT?'),'0\n');
    assert.equal(sim.snapshot().waveform.length,8); assert.equal(sim.snapshot().channels[0].frequency,25);
    await write('OUTP1:STAT OFF'); assert.equal(await query('OUTP1:STAT?'),'0\n');
    await assert.rejects(write('OUTP1:STAT MAYBE')); await assert.rejects(write('*RST'));
  } finally { await channel.close(); }
});

test('disconnect and replacement invalidate a handle without claiming output was disabled', async () => {
  const sim = createSimulatedTekAfg3102Transport(), ch = sim.open();
  await ch.write(enc.encode('OUTP2:STAT ON\n')); sim.disconnect();
  await assert.rejects(ch.write(enc.encode('OUTP2:STAT OFF\n')), /disconnected/);
  assert.equal(sim.snapshot().channels[1].enabled,true); await ch.close();
  sim.reconnect(); const next = sim.open(); assert.equal(sim.snapshot().channels[1].enabled,true);
  sim.replace('TEKTRONIX,AFG3102,REPLACED,FV:2'); await assert.rejects(next.read({maxBytes:16}), /replaced/); await next.close();
});

test('invalid and interrupted binary transfers do not replace existing edit memory', async () => {
  const sim = createSimulatedTekAfg3102Transport(), ch = sim.open(), before = sim.snapshot().waveform;
  try {
    await assert.rejects(ch.write(enc.encode('TRACE:DATA EMEMORY,#14\x00\n')), /incomplete/i);
    assert.deepEqual(sim.snapshot().waveform,before);
    sim.setFault('upload','partial-upload'); await assert.rejects(ch.write(enc.encode('TRACE:DATA EMEMORY,#14\x00\x00\x00\x00\n')), /interrupted/i);
    assert.deepEqual(sim.snapshot().waveform,before);
  } finally { await ch.close(); }
});
