import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeAfg3102Waveform, decodeAfg3102Waveform } from './TekAfg3102Waveform.mjs';
import { classifyAfg3102Identity, tekAfg3102Capabilities } from './TekAfg3102Capabilities.mjs';

test('only the original AFG3102 receives its model-specific profile', () => {
  assert.equal(classifyAfg3102Identity({ manufacturer: 'TEKTRONIX', model: 'AFG3102' }), true);
  for (const model of ['AFG3102B', 'AFG3102C', 'DPO2004B', 'AFG3101']) assert.equal(classifyAfg3102Identity({ manufacturer: 'TEKTRONIX', model }), false);
  assert.equal(classifyAfg3102Identity({ manufacturer: 'OTHER', model: 'AFG3102' }), false);
  assert.equal(tekAfg3102Capabilities.editMemory, 'shared');
});

test('encodes documented big-endian definite block and round trips with bounded quantization', () => {
  const samples = new Float64Array([-1, 0, 1, .25, -.75]);
  const encoded = encodeAfg3102Waveform(samples);
  assert.deepEqual([...encoded.slice(0, 9)], [35, 50, 49, 48, 0, 0, 31, 255, 63]);
  const decoded = decodeAfg3102Waveform(encoded);
  for (let i = 0; i < samples.length; i++) assert.ok(Math.abs(decoded[i] - samples[i]) <= 1 / 16382 + Number.EPSILON);
});

test('rejects invalid samples, lengths, codes and partial transfers', () => {
  for (const data of [new Float32Array([0]), new Float32Array([0, 2]), new Float32Array([0, NaN]), new Float32Array(131073)]) assert.throws(() => encodeAfg3102Waveform(data));
  const encoded = encodeAfg3102Waveform(new Float64Array([-1, 1]));
  assert.throws(() => decodeAfg3102Waveform(encoded.slice(0, -1)), /Incomplete/);
  encoded[encoded.length - 1] = 255; assert.throws(() => decodeAfg3102Waveform(encoded), /code/);
});
