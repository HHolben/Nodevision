// Nodevision/scripts/fake-audio-zero-probe.test.mjs
// Verify the fake-only diagnostic joins zero runs across worklet batches and limits retention.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('zero-run diagnostic records bounded runs across batches without changing delivery', async () => {
  class Port { set onmessage(fn) { this.callback = fn; } get onmessage() { return this.callback; } }
  const window = {}, source = await readFile(new URL('./fake-audio-zero-probe.mjs', import.meta.url), 'utf8');
  vm.runInNewContext(source, { window, MessagePort: Port, console });
  const port = new Port(); let delivered = 0; port.onmessage = () => { delivered++; };
  function batch(startFrame, values) {
    port.onmessage({ currentTarget: port, data: { type: 'batch', startFrame, channels: [values, values] } });
  }
  batch(0, [1, ...Array(10).fill(0)]); batch(11, [...Array(10).fill(0), 1]);
  assert.equal(delivered, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(window.__nvZeroProbe.runs)), [[{ startFrame: 1, length: 20 }], [{ startFrame: 1, length: 20 }]]);
  for (let i = 0; i < 20; i++) batch(22 + i * 17, [...Array(16).fill(0), 1]);
  assert.equal(window.__nvZeroProbe.runs[0].length, 12);
  assert.equal(window.__nvZeroProbe.runs[1].length, 12);
  batch(362, Array(19).fill(0));
  assert.deepEqual(JSON.parse(JSON.stringify(window.__nvZeroProbe.current)), [{ startFrame: 362, length: 19 }, { startFrame: 362, length: 19 }]);
});
