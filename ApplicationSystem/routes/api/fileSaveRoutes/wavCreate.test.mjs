// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/wavCreate.test.mjs
// This test exercises the production exclusive file-creation route with disposable WAV files.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import createFileSaveRouter from '../fileSaveRoutes.js';
import { inspectPcm16RecordingFile } from '../../../public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';

test('new WAV creation uses native PCM16 encoding and preserves exclusive create', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-wav-create-'));
  const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'Settings') };
  await fs.mkdir(ctx.notebookDir); await fs.mkdir(ctx.userSettingsDir);
  const router = createFileSaveRouter(ctx), layer = router.stack.find(item => item.route?.path === '/create');
  const handler = layer.route.stack[0].handle;
  async function create(body) {
    let status = 200, payload;
    const res = { status(value) { status = value; return this; }, send(value) { payload = value; return this; }, json(value) { payload = value; return this; } };
    await handler({ body, identity: { role: 'admin' }, headers: {}, socket: {} }, res);
    return { status, payload };
  }
  try {
    assert.equal((await create({ path: 'new.wav', wavSettings: { sampleRate: 44100, channels: 2 } })).status, 200);
    const bytes = await fs.readFile(path.join(ctx.notebookDir, 'new.wav'));
    const wav = inspectPcm16RecordingFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    assert.equal(wav.rate, 44100); assert.equal(wav.channels, 2); assert.equal(wav.frames, 0);
    assert.equal((await create({ path: 'new.wav' })).status, 409);
    assert.deepEqual(await fs.readFile(path.join(ctx.notebookDir, 'new.wav')), bytes);
    assert.equal((await create({ path: 'bad.wav', wavSettings: { sampleRate: 0, channels: 1 } })).status, 400);
    assert.equal((await create({ path: 'bad.txt', wavSettings: { channels: 1 } })).status, 400);
    assert.equal((await create({ path: 'default.wav' })).status, 200);
    const defaultFile = await fs.readFile(path.join(ctx.notebookDir, 'default.wav'));
    const defaultWav = inspectPcm16RecordingFile(defaultFile.buffer.slice(defaultFile.byteOffset, defaultFile.byteOffset + defaultFile.byteLength));
    assert.equal(defaultWav.rate, 48000); assert.equal(defaultWav.channels, 1);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
