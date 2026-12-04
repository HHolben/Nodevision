// Nodevision/ApplicationSystem/Instrumentation/FramedInstrumentExchange.test.mjs
// Fake partial stream reads verify message framing and resource limits without opening devices.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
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
test('oversize, malformed, truncated and unexpected trailing data close the transport', async () => {
  for (const chunks of [[encoder.encode('#3999')], [encoder.encode('#1x')], [encoder.encode('#14x')], [encoder.encode('OK\nEXTRA')], [encoder.encode('#11xZ')]]) {
    const t = transport(chunks); await assert.rejects(t.instance.request('CURVE?')); assert.equal(t.closed, 1);
  }
});
test('text response is reassembled from partial reads', async () => {
  const t = transport([encoder.encode('TEK'), encoder.encode('TRONIX\n')]); assert.equal(new TextDecoder().decode(await t.instance.request('*IDN?')), 'TEKTRONIX\n'); await t.instance.dispose();
});
