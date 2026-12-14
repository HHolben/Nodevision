// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.test.mjs
// This module tests PCM16 recording transactions, byte preservation, safe metadata policy, and revision-aware document ownership.

import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, MAX_WAV_BYTES } from './EncodeWav.mjs';
import { parseWavFormat } from './WavFormat.mjs';
import { inspectPcm16RecordingFile, writePcm16Recording } from './Pcm16RecordingWriter.mjs';
import { createWavRecordingDocument } from './WavRecordingDocument.mjs';

function fixture(extra = 'JUNK') {
  const basic = new Uint8Array(encodeWav({ sampleRate: 8000, channels: [Float32Array.of(.1, .2, .3, .4), Float32Array.of(-.1, -.2, -.3, -.4)] }));
  const chunk = Uint8Array.of(...[...extra].map(x => x.charCodeAt(0)), 3, 0, 0, 0, 11, 12, 13, 177);
  const out = new Uint8Array(basic.length + chunk.length); out.set(basic.subarray(0, 36)); out.set(chunk, 36); out.set(basic.subarray(36), 36 + chunk.length);
  new DataView(out.buffer).setUint32(4, out.length - 8, true); return out.buffer;
}
const signal = { sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.5, -.5)] };
const map = [{ source: 0, destination: 1 }];

test('PCM16 overwrite and append preserve all unmapped bytes and safe chunk padding', () => {
  const source = fixture(), original = new Uint8Array(source), format = parseWavFormat(source);
  const edit = writePcm16Recording(source, signal, { startFrame: 1, mapping: map });
  const result = new Uint8Array(edit.bytes), view = new DataView(edit.bytes);
  for (let i = 0; i < original.length; i++) if (![format.data.start + 6, format.data.start + 7, format.data.start + 10, format.data.start + 11].includes(i)) assert.equal(result[i], original[i]);
  assert.equal(view.getInt16(format.data.start + 6, true), 16384); assert.equal(view.getInt16(format.data.start + 10, true), -16384);
  const appended = writePcm16Recording(source, signal, { mode: 'append', mapping: map }), parsed = parseWavFormat(appended.bytes);
  assert.equal(parsed.frames, 6); assert.equal(parsed.view.getUint32(4, true), appended.bytes.byteLength - 8);
  assert.deepEqual([...new Uint8Array(appended.bytes, format.data.start, format.data.length)], [...new Uint8Array(source, format.data.start, format.data.length)]);
  assert.equal(parsed.view.getInt16(format.data.start + 16, true), 0); assert.equal(parsed.view.getInt16(format.data.start + 18, true), 16384);
});

test('positional, unknown, malformed and unsupported formats fail closed', () => {
  for (const name of ['cue ', 'smpl', 'fact', 'bext', 'ABCD', 'LIST']) assert.throws(() => inspectPcm16RecordingFile(fixture(name)), /cannot safely preserve/);
  const f = fixture(); new DataView(f).setUint16(34, 8, true); assert.throws(() => inspectPcm16RecordingFile(f));
  assert.throws(() => inspectPcm16RecordingFile(fixture().slice(0, -1)), /Invalid/);
  assert.throws(() => writePcm16Recording(fixture(), { ...signal, unit: 'V' }, { startFrame: 0, mapping: map }), /units/);
  assert.throws(() => writePcm16Recording(fixture(), { ...signal, channels: [signal.channels[0], signal.channels[0]] }, { startFrame: 0, mapping: map }), /Every recording channel/);
});

test('safe INFO chunks after data and their padding survive append and rate conversion', () => {
  const source = new Uint8Array(fixture()), chunk = Uint8Array.of(76, 73, 83, 84, 16, 0, 0, 0, 73, 78, 70, 79, 73, 78, 65, 77, 3, 0, 0, 0, 65, 66, 0, 222);
  const bytes = new Uint8Array(source.length + chunk.length); bytes.set(source); bytes.set(chunk, source.length); new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);
  const converted = writePcm16Recording(bytes.buffer, { sampleRate: 4000, unit: 'normalized', channels: [Float32Array.of(.25, .5)] }, { mode: 'append', mapping: map });
  const parsed = parseWavFormat(converted.bytes); assert.equal(parsed.frames, 8);
  assert.deepEqual([...new Uint8Array(converted.bytes).slice(-chunk.length)], [...chunk]);
  assert.deepEqual([...new Uint8Array(converted.bytes, parsed.data.start, 16)], [...source.slice(parsed.data.start, parsed.data.start + 16)]);
});

test('document tracks undo, redo, concurrent save revisions, failures, and disposal', async () => {
  const doc = createWavRecordingDocument({ id: 'test.wav', bytes: fixture(), diskRevision: 'disk-1' });
  doc.setCaret(1); doc.commit(signal, { mapping: map }); assert.equal(doc.isDirty, true); assert.equal(doc.revision, 1);
  let resolve, expected;
  const saving = doc.save(({ expected: value }) => { expected = value; return new Promise(done => { resolve = done; }); });
  assert.equal(expected, 'disk-1'); assert.equal(doc.undo(), true); assert.equal(doc.isDirty, true);
  resolve({ diskRevision: 'disk-2' }); assert.equal(await saving, false); assert.equal(doc.isDirty, true);
  assert.equal(doc.redo(), true); assert.equal(doc.isDirty, false);
  doc.commit(signal, { mode: 'append', mapping: map });
  await assert.rejects(doc.save(async () => { throw Error('conflict'); }), /conflict/); assert.equal(doc.isDirty, true);
  await doc.save(async ({ expected: value }) => { assert.equal(value, 'disk-2'); return { diskRevision: 'disk-3' }; });
  assert.equal(doc.isDirty, false); const snap = doc.snapshot(); new Uint8Array(snap)[0] = 0; assert.equal(new Uint8Array(doc.snapshot())[0], 82);
  doc.dispose(); assert.throws(() => doc.snapshot(), /disposed/);
});

test('a valid zero-frame PCM16 document can receive a new recording', () => {
  const doc = createWavRecordingDocument({ id: 'empty.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'empty' });
  doc.commit(signal, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
  assert.equal(parseWavFormat(doc.snapshot()).frames, 2); assert.equal(doc.undo(), true); assert.equal(parseWavFormat(doc.snapshot()).frames, 0); doc.dispose();
});

test('explicit empty-WAV rate adoption is atomic, undoable and respects WAV byte-rate limits', () => {
  const doc = createWavRecordingDocument({ id: 'empty.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array()] }), diskRevision: 'empty' });
  const capture = { sampleRate: 250000000, unit: 'normalized', channels: [Float32Array.of(.25, -.25)] }, options = { mode: 'append', mapping: [{ source: 0, destination: 0 }], adoptSampleRate: true };
  doc.commit(capture, options); let parsed = parseWavFormat(doc.snapshot());
  assert.equal(parsed.rate, 250000000); assert.equal(parsed.frames, 2); assert.equal(parsed.view.getInt16(parsed.data.start, true), 8192);
  assert.throws(() => doc.commit(capture, options), /empty WAV/);
  assert.equal(doc.undo(), true); assert.equal(doc.format.sampleRate, 48000); assert.equal(doc.format.frames, 0);
  assert.equal(doc.redo(), true); assert.equal(doc.format.sampleRate, 250000000); assert.equal(doc.format.frames, 2);
  doc.undo(); assert.throws(() => doc.commit({ ...capture, sampleRate: 0xffffffff }, options), /compatible/); assert.equal(doc.format.sampleRate, 48000); doc.dispose();
});

test('adopting a rate preserves a format chunk that follows the empty data chunk', () => {
  const initial = new Uint8Array(encodeWav({ sampleRate: 48000, channels: [new Float32Array()] }));
  const reordered = new Uint8Array(initial.length); reordered.set(initial.subarray(0, 12)); reordered.set(initial.subarray(36, 44), 12); reordered.set(initial.subarray(12, 36), 20);
  const result = writePcm16Recording(reordered.buffer, { sampleRate: 250000000, unit: 'normalized', channels: [Float32Array.of(.5)] },
    { mode: 'append', mapping: [{ source: 0, destination: 0 }], adoptSampleRate: true });
  const parsed = parseWavFormat(result.bytes); assert.equal(parsed.rate, 250000000); assert.equal(parsed.frames, 1); assert.equal(parsed.view.getInt16(parsed.data.start, true), 16384);
});

test('file limit is checked before extending the original and late save cannot revive a disposed document', async () => {
  const maximum = new Uint8Array(MAX_WAV_BYTES), header = new Uint8Array(encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }));
  maximum.set(header); const view = new DataView(maximum.buffer); view.setUint32(4, MAX_WAV_BYTES - 8, true); view.setUint32(40, MAX_WAV_BYTES - 44, true);
  assert.throws(() => writePcm16Recording(maximum.buffer, signal, { mode: 'append', mapping: [{ source: 0, destination: 0 }] }), /size limit/);
  const doc = createWavRecordingDocument({ id: 'late.wav', bytes: fixture(), diskRevision: 'old' }); let finish;
  const saving = doc.save(() => new Promise(resolve => { finish = resolve; })); doc.dispose(); finish({ diskRevision: 'new' });
  assert.equal(await saving, false); assert.throws(() => doc.snapshot(), /disposed/);
});
