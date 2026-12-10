// Fault messages must retain their cause when session result retrieval also fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecordingController } from './RecordingController.mjs';

test('failed result retrieval does not overwrite the underlying adapter failure', async () => {
  let close; const closed = new Promise(resolve => { close = resolve; });
  const updates = [];
  const session = { closed, state: 'faulted', reason: 'PortAudio startup failed', cleanupStatus: 'adapter-stop-failed',
    async start() { close(); }, takeResult() { throw Error('authorization invalid'); }, dispose() {} };
  const document = { format: { channels: 2, frames: 0, sampleRate: 48000 }, byteLength: 44, revision: 0 };
  const controller = createRecordingController(document, { createSession: () => session, onChange: value => updates.push(value) });
  try {
    await controller.start({ sampleRate: 48000, duration: 1, channels: 2, destination: 0, mode: 'append', startFrame: 0 });
    await closed; await new Promise(resolve => setImmediate(resolve));
    const update = updates.at(-1);
    assert.match(update.reason, /PortAudio startup failed/);
    assert.match(update.reason, /authorization invalid/);
    assert.equal(update.cleanupStatus, 'adapter-stop-failed');
  } finally { controller.dispose(); }
});
