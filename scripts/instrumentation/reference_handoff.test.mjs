// End-to-end fake-hardware reference output through the existing WAV import and document contracts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertReferenceCapture } from './convert_dpo2004b_reference.mjs';
import { sampledSignalFromPcm16Wav, sampledSignalFromTekReference } from './ReferenceSampledSignals.mjs';
import { validateAcquisitionConfig, validateSampleBatch } from '../../ApplicationSystem/public/DeviceManagement/SampledSignalContract.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Channel.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { importReleasedWav } from '../../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavReleasedImport.mjs';

const dir = dirname(fileURLToPath(import.meta.url));
const file = bytes => ({ size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), text: async () => bytes.toString('utf8') });
const fields = manifest => ({ manifest: { files: manifest ? [file(Buffer.from(JSON.stringify(manifest)))] : [], value: 'selected' }, mode: { value: 'append' }, start: { value: '0' }, destination: { value: '1' } });

test('fake USBTMC capture decodes calibration and imports with matching metadata, undo, redo and save/reopen', async () => {
  const root = await mkdtemp('/tmp/nv-scope-handoff-');
  try {
    const capturePath = join(root, 'capture.json');
    execFileSync('python3', ['-c', 'import sys; sys.path.insert(0,sys.argv[1]); import tek_dpo2004b_reference as t; from test_tek_dpo2004b_reference import FakeInstrument; t.write_capture(sys.argv[2],t.capture(FakeInstrument(),"C123","CH1"))', dir, capturePath]);
    const capture = JSON.parse(await readFile(capturePath, 'utf8'));
    const converted = convertReferenceCapture(capture, { unitsPerFullScale: 2, destinationRate: 8000, rateMode: 'preserve' });
    const sampled = sampledSignalFromTekReference(capture, 'scope-channel-1');
    assert.equal(sampled.config.unit, 'V'); assert.equal(sampled.config.timing.origin, -0.001); assert.deepEqual([...sampled.sampleBatch.channels[0]], [-1, 0, 1, 2]);
    const cliWav = join(root, 'scope.wav'), cliManifest = join(root, 'scope-manifest.json');
    execFileSync(process.execPath, [join(dir, 'convert_dpo2004b_reference.mjs'), '--capture', capturePath, '--output', cliWav, '--manifest', cliManifest, '--volts-full-scale', '2', '--rate', '8000', '--rate-mode', 'preserve']);
    assert.deepEqual(await readFile(cliWav), converted.wav);
    assert.equal(JSON.parse(await readFile(cliManifest, 'utf8')).wavSha256, converted.manifest.wavSha256);
    const csvPath = join(root, 'scope.csv');
    execFileSync(process.execPath, [join(dir, 'export_dpo2004b_reference.mjs'), capturePath, csvPath]);
    assert.equal(await readFile(csvPath, 'utf8'), 'frame,time_s,raw_code,voltage_V\n0,-0.001,0,-1\n1,-0.000875,2,0\n2,-0.00075,4,1\n3,-0.000625,6,2\n');
    assert.deepEqual([...converted.waveform.raw], [0, 2, 4, 6]); assert.deepEqual([...converted.waveform.volts], [-1, 0, 1, 2]);
    assert.equal(converted.manifest.sourceTimeOrigin, -0.001); assert.equal(converted.manifest.instrumentCalibration.yMultiplier, .5);
    const signal = decodeWav(converted.wav); assert.deepEqual([0, 1, 2, 3].map(i => channelRaw(signal.channels[0], i)), [-16384, 0, 16384, 32767]);
    const doc = createWavRecordingDocument({ id: 'destination.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
    let association; globalThis.window = { confirm: () => true };
    try {
      await importReleasedWav({ event: { isTrusted: true, target: { files: [file(converted.wav)], value: 'selected' } }, fields: fields(converted.manifest), getDocument: () => doc, canImport: () => true, onCommitted: (_, value) => { association = value; } });
      assert.equal(association.sourceManifest.instrumentCalibration.yMultiplier, .5); assert.equal(doc.format.frames, 4);
      assert.equal(doc.undo(), true); assert.equal(doc.format.frames, 0); assert.equal(doc.redo(), true); assert.equal(doc.format.frames, 4);
      const path = join(root, 'saved.wav');
      await doc.save(async ({ bytes }) => { await writeFile(path, new Uint8Array(bytes)); return { diskRevision: 'saved' }; });
      const reopened = decodeWav(await readFile(path)); assert.deepEqual([0, 1, 2, 3].map(i => channelRaw(reopened.channels[0], i)), [-16384, 0, 16384, 32767]);
    } finally { delete globalThis.window; doc.dispose(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('fake PortAudio PCM16 output retains channel order through WAV decode and the sampled-signal contract', async () => {
  const root = await mkdtemp('/tmp/nv-mic-handoff-');
  try {
    const path = join(root, 'microphone.wav'), metadataPath = join(root, 'microphone.json');
    execFileSync('python3', ['-c', 'import sys; sys.path.insert(0,sys.argv[1]); import microphone_reference as m; from test_microphone_reference import FakeAudio; p,r=m.acquire(FakeAudio(),device=0,expected_name="Fixture input",expected_host_api="Fake backend",duration=2/8000,rate=8000,channels=2); m.write_wav(sys.argv[2],p,rate=8000,channels=2); m.write_metadata(sys.argv[3],sys.argv[2],r)', dir, path, metadataPath]);
    const wav = await readFile(path), metadata = JSON.parse(await readFile(metadataPath, 'utf8')), decoded = decodeWav(wav);
    const sampled = sampledSignalFromPcm16Wav(wav, ['left', 'right']); assert.equal(sampled.config.encoding, 'float32');
    assert.deepEqual([...sampled.sampleBatch.channels[0]], [1 / 32768, 3 / 32768]);
    assert.deepEqual(decoded.channels.map(c => [channelRaw(c, 0), channelRaw(c, 1)]), [[1, 3], [-2, -4]]);
    const config = validateAcquisitionConfig({ sampleRate: 8000, channelIds: ['left', 'right'], unit: 'normalized', mode: 'finite', maxFrames: 2, encoding: 'float32' });
    const channels = decoded.channels.map(channel => Float32Array.from([0, 1], i => channelRaw(channel, i) / 32768));
    assert.equal(validateSampleBatch({ sequence: 0, startFrame: 0, sampleRate: 8000, unit: 'normalized', encoding: 'float32', channelIds: ['left', 'right'], channels }, config, 0, 0), channels);
    const doc = createWavRecordingDocument({ id: 'mic.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
    globalThis.window = { confirm: () => true };
    try {
      let association;
      await importReleasedWav({ event: { isTrusted: true, target: { files: [file(wav)], value: 'selected' } }, fields: fields(metadata), getDocument: () => doc, canImport: () => true, onCommitted: (_, value) => { association = value; } });
      assert.equal(association.sourceManifest.acquisition.channels, 2); assert.equal(doc.format.frames, 2);
      assert.equal(doc.undo(), true); assert.equal(doc.redo(), true);
      const saved = join(root, 'saved.wav'); await doc.save(async ({ bytes }) => { await writeFile(saved, new Uint8Array(bytes)); return { diskRevision: 'saved' }; });
      const reopened = decodeWav(await readFile(saved)); assert.deepEqual(reopened.channels.map(c => [channelRaw(c, 0), channelRaw(c, 1)]), [[1, 3], [-2, -4]]);
    } finally { delete globalThis.window; doc.dispose(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});
