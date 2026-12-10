// Exercise an explicitly supplied recording through the existing WAV import and document logic without a browser or hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createHash } from 'node:crypto';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { importReleasedWav } from '../../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavReleasedImport.mjs';
import { drawWavDocument } from '../../ApplicationSystem/Instrumentation/client/WavDocumentDisplay.mjs';
import { sampledSignalFromPcm16Wav } from './ReferenceSampledSignals.mjs';

const source = process.argv[2], metadataPath = process.argv[3];
if (!source || !isAbsolute(source) || (metadataPath && !isAbsolute(metadataPath)) || process.argv.length < 3 || process.argv.length > 4) throw Error('Usage: node --import ./scripts/register-browser-test-imports.mjs scripts/instrumentation/real_microphone_regression.mjs ABSOLUTE_EXISTING_WAV [ABSOLUTE_METADATA_JSON]');

test('explicit existing PCM16 recording survives import, drawing, editing, undo/redo and save/reopen', async () => {
  const bytes = await readFile(source), format = parseWavFormat(bytes);
  assert.equal(format.encoding, 1); assert.equal(format.bits, 16); assert.ok(format.frames > 0);
  assert.ok(format.frames * format.channels <= 4_000_000);
  const pcm = bytes.subarray(format.data.start, format.data.start + format.data.length);
  const { config, sampleBatch } = sampledSignalFromPcm16Wav(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), Array.from({ length: format.channels }, (_, index) => `channel-${index + 1}`));
  assert.equal(config.sampleRate, format.rate); assert.equal(sampleBatch.channels.length, format.channels);
  for (let frame = 0; frame < format.frames; frame++) for (let channel = 0; channel < format.channels; channel++)
    assert.equal(sampleBatch.channels[channel][frame], pcm.readInt16LE((frame * format.channels + channel) * 2) / 32768);
  const root = await mkdtemp('/tmp/nv-existing-mic-');
  const doc = createWavRecordingDocument({ id: 'disposable.wav', bytes: encodeWav({ sampleRate: format.rate, channels: Array.from({ length: format.channels }, () => new Float32Array(0)) }), diskRevision: 'initial' });
  globalThis.window = { confirm: () => true };
  try {
    const file = { size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    const metadata = metadataPath ? await readFile(metadataPath) : null;
    const fields = { manifest: { files: metadata ? [{ size: metadata.length, text: async () => metadata.toString('utf8') }] : [], value: '' }, mode: { value: 'append' }, start: { value: '0' }, destination: { value: '1' } };
    let association;
    await importReleasedWav({ event: { isTrusted: true, target: { files: [file], value: 'selected' } }, fields, getDocument: () => doc, canImport: () => true, onCommitted: (_, result) => { association = result; } });
    if (metadata) { assert.equal(association.sourceManifest.kind, 'nodevision.microphone-wav-acquisition'); assert.equal(association.sourceSha256, createHash('sha256').update(bytes).digest('hex')); }
    assert.equal(doc.format.frames, format.frames);
    const imported = Buffer.from(doc.snapshot()), actual = parseWavFormat(imported);
    assert.deepEqual(imported.subarray(actual.data.start, actual.data.start + actual.data.length), pcm);
    const spans = [], labels = [], context = { clearRect() {}, beginPath() {}, moveTo(x, y) { this.y = y; }, lineTo(x, y) { spans.push(Math.abs(y - this.y)); }, stroke() {}, fillText(text) { labels.push(text); } };
    const canvas = { width: 500, style: {}, setAttribute() {}, getContext: () => context }, nodes = { waveform: canvas, 'caret-frame': {}, 'document-info': {} };
    drawWavDocument({ getElementById: id => nodes[id] }, doc);
    assert.equal(labels.length, format.channels); assert.ok(spans.some(value => value > 0));
    // The document intentionally retains one transaction, so verify import undo before editing.
    assert.equal(doc.undo(), true); assert.equal(doc.format.frames, 0); assert.equal(doc.redo(), true); assert.equal(doc.format.frames, format.frames);
    doc.commit({ sampleRate: format.rate, unit: 'normalized', channels: [Float32Array.of(.75)] }, { mode: 'overwrite', startFrame: 0, mapping: [{ source: 0, destination: 0 }] });
    const edited = Buffer.from(doc.snapshot()), editedFormat = parseWavFormat(edited);
    assert.equal(edited.readInt16LE(editedFormat.data.start), 24576);
    assert.deepEqual(edited.subarray(editedFormat.data.start + 2), imported.subarray(actual.data.start + 2));
    assert.equal(doc.undo(), true); assert.deepEqual(Buffer.from(doc.snapshot()), imported);
    assert.equal(doc.redo(), true); assert.deepEqual(Buffer.from(doc.snapshot()), edited);
    assert.equal(doc.undo(), true); assert.deepEqual(Buffer.from(doc.snapshot()), imported);
    const saved = join(root, 'saved.wav'); await doc.save(async ({ bytes: value }) => { await writeFile(saved, new Uint8Array(value)); return { diskRevision: 'saved' }; });
    const reopened = await readFile(saved), info = parseWavFormat(reopened);
    assert.deepEqual(reopened.subarray(info.data.start, info.data.start + info.data.length), pcm);
    console.log(JSON.stringify({ sourceSha256: createHash('sha256').update(bytes).digest('hex'), rate: info.rate, channels: info.channels, frames: info.frames, componentCanvas: 'nonzero waveform spans' }));
  } finally { doc.dispose(); delete globalThis.window; await rm(root, { recursive: true, force: true }); }
});
