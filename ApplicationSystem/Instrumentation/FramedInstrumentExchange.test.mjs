// Nodevision/ApplicationSystem/Instrumentation/FramedInstrumentExchange.test.mjs
// Fake partial stream reads verify message framing and resource limits without opening devices.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { decodeTekDpo2000bWaveform } from '../public/Instrumentation/TekDpo2000bWaveform.mjs';
const encoder = new TextEncoder();
function transport(chunks) {
  let closed = 0;
  const stream = createFramedInstrumentExchange({ write: async bytes => assert.ok(bytes.length), read: async () => chunks.shift() || new Uint8Array(), close: async () => { closed++; } });
  return { instance: createInstrumentTransport(stream, { maxResponseBytes: 100 }), get closed() { return closed; } };
}
test('partial binary response keeps embedded newline as sample data', async () => {
  const t = transport([encoder.encode(':CUR'), encoder.encode('VE #'), encoder.encode('14'), new Uint8Array([0, 10]), new Uint8Array([2, 3, 13]), new Uint8Array([10])]);
  const result = await t.instance.request('CURVE?'); assert.deepEqual([...result.slice(-6)], [0, 10, 2, 3, 13, 10]); await t.instance.dispose(); assert.equal(t.closed, 1);
});
test('abbreviated and full waveform headers survive fragmented reads and embedded newlines', async () => {
  const preamble = { points: 4, bytesPerPoint: 1, format: 'RI', byteOrder: 'MSB', channel: 'CH1', pointFormat: 'Y', pointOffset: 0, xUnit: 's', yUnit: 'V', xIncrement: 4e-9, xZero: 0, yMultiplier: 0.1, yOffset: 0, yZero: 0 };
  for (const prefix of [':CURV ', ':CURVE ', 'CURV ', 'CURVE ']) {
    const bytes = new Uint8Array([...encoder.encode(prefix + '#14'), 0, 10, 2, 3, 10]);
    const chunks = [...bytes].map(byte => new Uint8Array([byte]));
    const t = transport(chunks);
    const block = await t.instance.request('CURVE?');
    const waveform = decodeTekDpo2000bWaveform(block, preamble);
    assert.deepEqual([...waveform.raw], [0, 10, 2, 3], prefix);
    await t.instance.dispose();
  }
});
test('AFG edit-memory response headers preserve binary newlines during fragmented reads', async () => {
  for (const prefix of [':TRACE:DATA ',':TRAC:DATA ',':DATA:DATA ','TRACE:DATA ']) {
    const bytes = new Uint8Array([...encoder.encode(prefix + '#14'),0,10,2,3,10]);
    // Use one-byte fragments so the header cannot be mistaken for a text reply.
    const chunks = [...bytes].map(value=>new Uint8Array([value]));
    const framed = createFramedInstrumentExchange({ write:async()=>{}, read:async()=>chunks.shift() || new Uint8Array(), close:async()=>{} });
    const result=await framed.exchange('TRACE:DATA? EMEMORY',{signal:new AbortController().signal,maxBytes:100});
    assert.deepEqual([...result.slice(-5)],[0,10,2,3,10],prefix);
  }
});
test('oversize, malformed, truncated and unexpected trailing data close the transport', async () => {
  for (const chunks of [[encoder.encode('#3999')], [encoder.encode('#1x')], [encoder.encode('#14x')], [encoder.encode('OK\nEXTRA')], [encoder.encode('#11xZ')]]) {
    const t = transport(chunks); await assert.rejects(t.instance.request('CURVE?')); assert.equal(t.closed, 1);
  }
});
test('text response is reassembled from partial reads', async () => {
  const t = transport([encoder.encode('TEK'), encoder.encode('TRONIX\n')]); assert.equal(new TextDecoder().decode(await t.instance.request('*IDN?')), 'TEKTRONIX\n'); await t.instance.dispose();
});
