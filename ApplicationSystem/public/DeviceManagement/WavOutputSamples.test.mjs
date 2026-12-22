import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../PanelInstances/Common/Waveform/Wav/WavFormat.mjs';
import { extractWavOutputChannel, normalizedWavOutputRange, sliceWavOutput } from './WavOutputSamples.mjs';

test('channel extraction copies PCM codes without modifying source or changing its rate', () => {
  const bytes = encodeWav({ sampleRate:48000, channels:[new Float32Array([-.5,0,.5]),new Float32Array([.25,-.25,.75])] }), original = bytes.slice(0);
  const mono = parseWavFormat(extractWavOutputChannel(bytes,1));
  assert.equal(mono.channels,1); assert.equal(mono.rate,48000); assert.equal(mono.frames,3);
  assert.deepEqual([...normalizedWavOutputRange(bytes,1,0,3)],[.25,-.25,.75]);
  assert.deepEqual([...normalizedWavOutputRange(mono.view,0,0,3)],[.25,-.25,.75]);
  assert.deepEqual(new Uint8Array(bytes),new Uint8Array(original));
  const cropped = sliceWavOutput(bytes,{first:1,last:3}); assert.equal(parseWavFormat(cropped).channels,2); assert.deepEqual([...normalizedWavOutputRange(cropped,1,0,2)],[-.25,.75]);
  assert.throws(() => extractWavOutputChannel(bytes,2));
});

test('odd-sized eight-bit mono output preserves padding and exact codes', () => {
  const pcm16 = encodeWav({sampleRate:8000,channels:[new Float32Array([0,0,0])]});
  const bytes = new ArrayBuffer(48), v = new DataView(bytes), input = new Uint8Array(pcm16); new Uint8Array(bytes).set(input.subarray(0,44));
  v.setUint32(4,40,true); v.setUint32(28,8000,true); v.setUint16(32,1,true); v.setUint16(34,8,true); v.setUint32(40,3,true); new Uint8Array(bytes).set([0,128,255,0],44);
  const extracted = extractWavOutputChannel(bytes,0), parsed = parseWavFormat(extracted);
  assert.equal(parsed.frames,3); assert.deepEqual([...normalizedWavOutputRange(extracted,0,0,3)],[-1,0,127/128]);
});
