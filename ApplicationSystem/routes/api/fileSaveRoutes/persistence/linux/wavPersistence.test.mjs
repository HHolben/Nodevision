// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/wavPersistence.test.mjs
// Verify edited WAV bytes through the real worker and independently decode the persisted PCM with Python's wave module.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { encodeWav } from '../../../../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createWavRecordingDocument } from '../../../../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { saveNotebookDocument } from '../service.mjs';

const hash = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');
const exec = promisify(execFile);
test('recording edit, undo, redo and independent PCM decode survive real persistence', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-wav-persistence-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings'), file = path.join(notebookRoot, 'audio.wav');
  let doc;
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    const original = encodeWav({ sampleRate: 8000, channels: [Float32Array.of(0, .25, .5, -.5), Float32Array.of(0, -.25, -.5, .5)] });
    const save = (bytes, expectedSha256) => saveNotebookDocument({ notebookRoot, userSettingsRoot, relativePath: 'audio.wav', content: Buffer.from(bytes).toString('base64'), encoding: 'base64', expectedSha256 });
    await save(original, null);
    doc = createWavRecordingDocument({ id: 'audio.wav', bytes: original, diskRevision: hash(original) });
    const signal = { sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.5, -.5)] };
    doc.commit(signal, { startFrame: 1, mapping: [{ source: 0, destination: 1 }] });
    const edited = Buffer.from(doc.snapshot());
    assert.equal(doc.undo(), true); assert.deepEqual(Buffer.from(doc.snapshot()), Buffer.from(original));
    assert.equal(doc.redo(), true); assert.deepEqual(Buffer.from(doc.snapshot()), edited);
    await doc.save(async ({ bytes, expected }) => ({ diskRevision: (await save(bytes, expected)).revision }));
    assert.equal(doc.isDirty, false);
    assert.deepEqual(await fs.readFile(file), edited);
    const script = "import json,struct,sys,wave\nw=wave.open(sys.argv[1],'rb'); n=w.getnframes(); print(json.dumps({'rate':w.getframerate(),'channels':w.getnchannels(),'samples':list(struct.unpack('<'+'h'*(n*w.getnchannels()),w.readframes(n)))}))";
    const decoded = JSON.parse((await exec('python3', ['-c', script, file])).stdout);
    assert.deepEqual(decoded, { rate: 8000, channels: 2, samples: [0, 0, 8192, 16384, 16384, -16384, -16384, 16384] });
    doc.commit(signal, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    await assert.rejects(doc.save(async ({ bytes }) => save(bytes, '0'.repeat(64))), { code: 'REVISION_CONFLICT' });
    assert.equal(doc.isDirty, true); assert.deepEqual(await fs.readFile(file), edited);
  } finally { doc?.dispose(); await fs.rm(root, { recursive: true, force: true }); }
});
