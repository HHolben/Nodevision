// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.test.mjs
// This module verifies native PCM WAV serialization, validation, multichannel ordering, and compatibility with the shared WAV decoder.

import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, MAX_WAV_BYTES } from './EncodeWav.mjs';
import { parseWavFormat } from './WavFormat.mjs';
import { decodeWav } from './DecodeWav.mjs';
import { channelRaw } from '../Channel.mjs';
import { encodePcm16Wav, BrowserMicrophoneWavCapture } from '../../../../Speech/BrowserMicrophoneWavCapture.mjs';

test('stereo RIFF header, interleaving, little-endian conversion, and clipping', () => {
  const bytes = encodeWav({ sampleRate: 48000, channels: [Float64Array.of(-1, -.5, 0, .5, 1, 5), Float64Array.of(1, .5, 0, -.5, -1, -5)] });
  const view = new DataView(bytes), tag = (offset, n) => String.fromCharCode(...new Uint8Array(bytes, offset, n));
  assert.equal(tag(0, 4), 'RIFF'); assert.equal(tag(8, 8), 'WAVEfmt '); assert.equal(tag(36, 4), 'data');
  assert.equal(view.getUint32(4, true), bytes.byteLength - 8);
  assert.equal(view.getUint32(16, true), 16); assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2); assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(28, true), 192000); assert.equal(view.getUint16(32, true), 4);
  assert.equal(view.getUint16(34, true), 16); assert.equal(view.getUint32(40, true), 24);
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => view.getInt16(44 + i * 2, true)), [-32768, 32767, -16384, 16384, 0, 0, 16384, -16384, 32767, -32768, 32767, -32768]);
  assert.deepEqual([...new Uint8Array(bytes, 44, 4)], [0, 128, 255, 127]);
  const parsed = parseWavFormat(bytes); assert.equal(parsed.frames, 6); assert.equal(parsed.rate, 48000);
});

test('empty recordings produce valid zero-frame files and integer PCM codes round-trip exactly', () => {
  const empty = encodeWav({ channels: [new Float32Array()], sampleRate: 8000 });
  assert.equal(empty.byteLength, 44); assert.equal(parseWavFormat(empty).frames, 0);
  const all = Float64Array.from({ length: 65536 }, (_, i) => (i - 32768) / 32768);
  const decoded = decodeWav(encodeWav({ channels: [all], sampleRate: 44100 }));
  for (let i = 0; i < all.length; i++) assert.equal(channelRaw(decoded.channels[0], i), i - 32768);
});

test('invalid formats, sizes, values, and sample rates fail explicitly', () => {
  const good = { channels: [Float32Array.of(0)], sampleRate: 44100 };
  for (const value of [NaN, Infinity, -Infinity]) assert.throws(() => encodeWav({ ...good, channels: [Float64Array.of(value)] }), /finite/);
  for (const rate of [0, -1, 1.5, NaN, Infinity, 0x100000000]) assert.throws(() => encodeWav({ ...good, sampleRate: rate }), /rate/);
  assert.throws(() => encodeWav({ ...good, sampleRate: 0xffffffff }), /byte rate/);
  assert.throws(() => encodeWav({ ...good, channels: [] }), /channels/);
  assert.throws(() => encodeWav({ ...good, channels: [Float32Array.of(1), new Float32Array(0)] }), /equal/);
  assert.throws(() => encodeWav({ ...good, channels: [[0]] }), /channels/);
  assert.throws(() => encodeWav({ ...good, format: '__proto__' }), /encoding/);
  const shared = new Float32Array(MAX_WAV_BYTES / 64);
  assert.throws(() => encodeWav({ ...good, channels: Array(32).fill(shared) }), /limit/);
});

test('speech compatibility wrapper uses the shared encoder and releases capture after an encoding failure', async () => {
  const blob = encodePcm16Wav(Float32Array.of(0, .5, -1), 16000);
  assert.equal(blob.type, 'audio/wav'); assert.equal(parseWavFormat(await blob.arrayBuffer()).frames, 3);
  let stopped = false, closed = false;
  const capture = new BrowserMicrophoneWavCapture({});
  capture.stream = { getTracks: () => [{ stop() { stopped = true; } }] };
  capture.context = { sampleRate: 16000, close() { closed = true; return Promise.resolve(); } };
  capture.chunks = [Float32Array.of(NaN)];
  await assert.rejects(capture.stop(), /finite/);
  assert.ok(stopped && closed); assert.equal(capture.stream, null);
});
