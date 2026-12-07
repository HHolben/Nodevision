// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingRecovery.test.mjs
// These tests kill competing disposable recording writers at defined transaction stages and verify the resulting committed revisions. They use only temporary files and synthetic audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createProtectedRecordingStore } from './ProtectedRecordingStore.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const fixture = fileURLToPath(new URL('./RecordingCrashFixture.mjs', import.meta.url));
const wav = value => encodeWav({ sampleRate: 8000, channels: [Float32Array.of(value, -.25, .5)] });
function child(directory, id, revision, stage) {
  return fork(fixture, [directory, id, revision || 'null', stage], { execArgv: ['--expose-gc'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
}
function message(process) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { process.kill('SIGKILL'); reject(Error('Recording fixture timed out.')); }, 10000);
    process.once('message', value => { clearTimeout(timer); resolve(value); });
    process.once('error', error => { clearTimeout(timer); reject(error); });
    process.once('exit', () => { clearTimeout(timer); reject(Error('Recording fixture exited before reporting.')); });
  });
}
async function kill(process) {
  if (process.exitCode !== null || process.signalCode !== null) return;
  const closed = new Promise(resolve => process.once('close', resolve)); process.kill('SIGKILL'); await closed;
}

for (const stage of ['locked', 'revision-written', 'head-written', 'head-renamed']) {
  test(`recovers a writer killed at ${stage} without overwriting a committed revision`, async () => {
    const directory = await mkdtemp('/tmp/nv-recording-crash-'); let writer;
    try {
      const store = await createProtectedRecordingStore({ directory }), id = store.createId();
      const first = await store.save({ id, bytes: wav(.25), expected: null });
      writer = child(directory, id, first.diskRevision, stage); assert.deepEqual(await message(writer), { stage });
      await new Promise(resolve => setTimeout(resolve, 80));
      await assert.rejects(store.save({ id, bytes: wav(.75), expected: first.diskRevision }), { code: 'STORE_BUSY' });
      await kill(writer); writer = null;
      const recovered = await store.load(id);
      if (stage === 'head-renamed') {
        assert.notEqual(recovered.diskRevision, first.diskRevision);
        await assert.rejects(store.save({ id, bytes: wav(.75), expected: first.diskRevision }), { code: 'REVISION_CONFLICT' });
      } else assert.equal(recovered.diskRevision, first.diskRevision);
      const saved = await store.save({ id, bytes: wav(.75), expected: recovered.diskRevision });
      assert.equal((await store.load(id)).diskRevision, saved.diskRevision);
      assert.equal((await readdir(directory)).some(name => /^\.(?:head|revision)-/.test(name)), false);
    } finally { if (writer) await kill(writer); await rm(directory, { recursive: true, force: true }); }
  });
}

test('a failure after publishing the head reports an uncertain commit', async () => {
  const directory = await mkdtemp('/tmp/nv-recording-uncertain-');
  try {
    const store = await createProtectedRecordingStore({ directory, onCheckpoint: stage => { if (stage === 'head-renamed') throw Error('injected failure'); } });
    const id = store.createId(); await assert.rejects(store.save({ id, bytes: wav(.25), expected: null }), { code: 'COMMIT_UNCERTAIN' });
    assert.ok((await store.load(id)).diskRevision);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
