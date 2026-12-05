// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.test.mjs
// Real disposable filesystem, with no access to protected or physical user data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createProtectedRecordingStore } from './ProtectedRecordingStore.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
const wav = value => encodeWav({ sampleRate: 8000, channels: [Float32Array.of(value, -.25, .5)] });

test('exclusive creation, revision-aware document save and reopen', async () => {
  const directory = await mkdtemp('/tmp/nv-rec-store-');
  try {
    const store = await createProtectedRecordingStore({ directory }), id = store.createId(), first = await store.save({ id, bytes: wav(.25), expected: null });
    const opened = await store.load(id); assert.equal(opened.diskRevision, first.diskRevision); assert.deepEqual(new Uint8Array(opened.bytes), new Uint8Array(wav(.25)));
    await assert.rejects(store.save({ id, bytes: wav(.5), expected: null }), { code: 'REVISION_CONFLICT' });
    const doc = createWavRecordingDocument(opened); doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.75)] }, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    assert.equal(await doc.save(store.save), true); const after = await store.load(id); assert.equal(new DataView(after.bytes).getInt16(50, true), 24576);
    const path = join(directory, `${id}.${after.diskRevision}.wav`);
    const decoded = execFileSync('python3', ['-c', 'import wave,struct,sys; w=wave.open(sys.argv[1],"rb"); print(w.getnchannels(),w.getframerate(),w.getnframes(),struct.unpack("<4h",w.readframes(4))[-1])', path], { encoding: 'utf8' }).trim();
    assert.equal(decoded, '1 8000 4 24576'); doc.dispose();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('competing saves cannot both replace the same expected revision', async () => {
  const directory = await mkdtemp('/tmp/nv-rec-store-');
  try {
    const store = await createProtectedRecordingStore({ directory }), id = store.createId(), original = await store.save({ id, bytes: wav(.25), expected: null });
    const results = await Promise.allSettled([store.save({ id, bytes: wav(.5), expected: original.diskRevision }), store.save({ id, bytes: wav(.75), expected: original.diskRevision })]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1); assert.equal(results.filter(result => result.status === 'rejected').length, 1);
    assert.notEqual((await store.load(id)).diskRevision, original.diskRevision);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('cancellation, malformed IDs, quota, corruption and unexpected links fail closed', async () => {
  const directory = await mkdtemp('/tmp/nv-rec-store-');
  try {
    const store = await createProtectedRecordingStore({ directory, maxFileBytes: 128, maxStoreBytes: 128 }), id = store.createId(), abort = new AbortController(); abort.abort();
    await assert.rejects(store.save({ id, bytes: wav(.25), expected: null, signal: abort.signal }), /cancelled/);
    await assert.rejects(store.load('../bad'), /identity/); await assert.rejects(store.save({ id, bytes: new ArrayBuffer(48), expected: null }), /WAV|RIFF/);
    const first = await store.save({ id, bytes: wav(.25), expected: null });
    await assert.rejects(store.save({ id, bytes: wav(.5), expected: first.diskRevision }), /capacity/);
    await writeFile(join(directory, `${id}.${first.diskRevision}.wav`), Buffer.alloc(50)); await assert.rejects(store.load(id), /integrity/);
    await symlink('/etc/passwd', join(directory, 'foreign')); await assert.rejects(store.save({ id: store.createId(), bytes: wav(.5), expected: null }), /Unexpected/);
    assert.ok((await readdir(directory)).includes('foreign'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('a replaced recording directory is refused without touching the replacement', async () => {
  const directory = await mkdtemp('/tmp/nv-rec-swap-'), moved = `${directory}-old`;
  try {
    const store = await createProtectedRecordingStore({ directory }), id = store.createId();
    await store.save({ id, bytes: wav(.25), expected: null });
    await rename(directory, moved); await mkdir(directory, { mode: 0o700 }); await writeFile(join(directory, 'keep'), 'sentinel');
    await assert.rejects(store.list(), /directory changed/); await assert.rejects(store.load(id), /directory changed/);
    await assert.rejects(store.save({ id, bytes: wav(.5), expected: null }), /directory changed/);
    assert.equal(await readFile(join(directory, 'keep'), 'utf8'), 'sentinel');
  } finally { await rm(directory, { recursive: true, force: true }); await rm(moved, { recursive: true, force: true }); }
});

test('a stranded lock does not prevent reopening the last committed recording', async () => {
  const directory = await mkdtemp('/tmp/nv-rec-recovery-');
  try {
    const store = await createProtectedRecordingStore({ directory }), id = store.createId(), saved = await store.save({ id, bytes: wav(.25), expected: null });
    await mkdir(join(directory, '.write-lock'));
    assert.equal((await store.load(id)).diskRevision, saved.diskRevision);
    await assert.rejects(store.save({ id, bytes: wav(.5), expected: saved.diskRevision }), { code: 'EEXIST' });
    await rm(join(directory, '.write-lock'), { recursive: true });
    assert.notEqual((await store.save({ id, bytes: wav(.5), expected: saved.diskRevision })).diskRevision, saved.diskRevision);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
