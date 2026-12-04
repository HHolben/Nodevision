// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.test.mjs
// This module verifies simulation-only recording ownership, cancellation, explicit application, and late-session protection for WAV documents.

import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from './EncodeWav.mjs';
import { createWavRecordingDocument } from './WavRecordingDocument.mjs';
import { createSimulatedRecordingController } from './SimulatedRecordingController.mjs';
import { createSimulationOnlySession } from '../../../../DeviceManagement/SimulationOnlySession.mjs';
import { createRecordingController } from './RecordingController.mjs';

function fixture() { return createWavRecordingDocument({ id: 'sim.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(800)] }), diskRevision: 'original' }); }
const settings = { sampleRate: 8000, duration: .05, channels: 1, destination: 0, mode: 'overwrite', startFrame: 5, shape: 'sine', frequency: 400, amplitude: .5 };
function reviewed(doc) {
  let resolve; const done = new Promise(r => { resolve = r; });
  const controller = createSimulatedRecordingController(doc, { onChange(event) { if (event.state === 'review') resolve(); } });
  return { controller, done };
}

test('completed simulation requires explicit apply and creates one undoable document edit', async () => {
  const doc = fixture(), { controller, done } = reviewed(doc), original = doc.snapshot();
  await controller.start(settings); await done;
  assert.equal(doc.isDirty, false); assert.deepEqual(new Uint8Array(doc.snapshot()), new Uint8Array(original));
  const edit = controller.apply(); assert.deepEqual(edit, { startFrame: 5, endFrame: 405 }); assert.equal(doc.isDirty, true);
  assert.equal(doc.undo(), true); assert.deepEqual(new Uint8Array(doc.snapshot()), new Uint8Array(original));
  assert.equal(doc.redo(), true); assert.notDeepEqual(new Uint8Array(doc.snapshot()), new Uint8Array(original));
  controller.dispose(); doc.dispose();
});

test('cancellation, invalid mapping, changed documents and disposal do not commit samples', async () => {
  const doc = fixture(), original = doc.snapshot(), { controller, done } = reviewed(doc);
  await assert.rejects(controller.start({ ...settings, destination: 2 }), /settings/);
  await assert.rejects(controller.start({ ...settings, sampleRate: 400 }), /conversion ratio/);
  await controller.start(settings); await controller.cancel(); assert.equal(controller.state, 'idle');
  assert.deepEqual(new Uint8Array(doc.snapshot()), new Uint8Array(original));
  await controller.start(settings); await done;
  doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.2)] }, { startFrame: 0, mapping: [{ source: 0, destination: 0 }] });
  assert.throws(() => controller.apply(), /changed during recording/);
  await controller.cancel(); controller.dispose(); doc.dispose(); assert.throws(() => controller.apply(), /disposed/);
});

test('simulation-only boundary rejects caller-provided adapters and acquires without media APIs', async () => {
  const config = { sampleRate: 8000, channels: 1, frames: 64, shape: 'square', frequency: 100, amplitude: .5 };
  assert.throws(() => createSimulationOnlySession({ ...config, adapter: { start() { throw Error('physical'); } } }), /simulation-only/);
  const session = createSimulationOnlySession(config); await session.start(); await session.closed;
  assert.equal(session.takeResult().frames, 64); await session.dispose();
});

test('recording reports failed adapter cleanup instead of implying the device was released', async () => {
  const doc = fixture(), reports = [];
  const session = { state: 'completed', reason: 'Captured', cleanupStatus: 'adapter-stop-failed', closed: Promise.resolve(), start: async () => {},
    takeResult: () => ({ frames: 1, sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.25)] }), dispose() {} };
  const controller = createRecordingController(doc, { createSession: () => session, onChange: event => reports.push(event) });
  await controller.start(settings); await Promise.resolve();
  assert.equal(controller.state, 'review'); assert.match(reports.at(-1).reason, /device may still be in use/i);
  controller.apply(); assert.match(reports.at(-1).reason, /device may still be in use/i);
  controller.dispose(); doc.dispose();
});
