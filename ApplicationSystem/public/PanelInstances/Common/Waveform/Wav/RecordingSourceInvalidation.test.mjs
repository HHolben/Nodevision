// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingSourceInvalidation.test.mjs
// This module verifies that a lost source discards active or staged samples and does not update a disposed editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRecordingSourceSelection } from './RecordingSourceSelection.mjs';
import { observeRecordingSource } from './RecordingSourceInvalidation.mjs';
import { createRecordingController } from './RecordingController.mjs';
import { createWavRecordingDocument } from './WavRecordingDocument.mjs';
import { encodeWav } from './EncodeWav.mjs';

test('catalog removal cancels an owned acquisition and reports only to a live owner', async () => {
  let items = [{ id: 'generator', instanceId: 'first', name: 'Generator', availability: 'available', channels: ['out'] }], notify, resolveCancel, closed = false;
  const catalog = { list: () => items, subscribe(listener) { notify = listener; return () => {}; } };
  const selection = createRecordingSourceSelection({ catalog }), controller = { state: 'recording' }, messages = [];
  selection.subscribe(() => { throw Error('An unrelated observer failed'); });
  const off = observeRecordingSource(selection, { controller: () => controller, cancel: () => new Promise(resolve => { resolveCancel = () => { controller.state = 'idle'; resolve(); }; }), status: text => messages.push(text), disposed: () => closed });
  items = []; notify(); assert.equal(selection.snapshot().source, null); assert.equal(typeof resolveCancel, 'function'); resolveCancel(); await Promise.resolve();
  assert.match(messages.at(-1), /pending samples were discarded/);
  items = [{ id: 'generator', instanceId: 'second', name: 'Generator', availability: 'available', channels: ['out'] }]; notify(); selection.select('generator'); controller.state = 'review';
  items = []; notify(); closed = true; resolveCancel(); await Promise.resolve(); assert.equal(messages.length, 1);
  off(); selection.dispose();
});

test('source invalidation immediately blocks apply and restart until controller cleanup finishes', async () => {
  let items = [{ id: 'generator', instanceId: 'one', name: 'Generator', availability: 'available', channels: ['out'] }], notify, finish;
  const selection = createRecordingSourceSelection({ catalog: { list: () => items, subscribe(listener) { notify = listener; return () => {}; } } });
  const doc = createWavRecordingDocument({ id: 'test.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(8)] }), diskRevision: 'initial' });
  const session = { state: 'active', closed: new Promise(() => {}), start: async () => {}, cancel: () => new Promise(resolve => { finish = resolve; }), dispose() {} };
  const controller = createRecordingController(doc, { createSession: () => session });
  const off = observeRecordingSource(selection, { controller: () => controller, cancel: () => controller.cancel(), status() {}, disposed: () => false });
  const settings = { sampleRate: 8000, duration: .01, channels: 1, destination: 0, mode: 'append', startFrame: 0, shape: 'sine', frequency: 400, amplitude: .5 };
  await controller.start(settings); items = []; notify(); assert.equal(controller.state, 'cancelling');
  assert.throws(() => controller.apply(), /ready to apply/); await assert.rejects(controller.start(settings), /Finish or discard/);
  finish(); await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(controller.state, 'idle'); assert.equal(doc.isDirty, false);
  off(); selection.dispose(); controller.dispose(); doc.dispose();
});

test('a fully released document-owned result remains available after its source disappears', () => {
  let items = [{ id: 'generator', instanceId: 'one', name: 'Input', availability: 'available', channels: ['out'] }], notify, cancelled = false, message;
  const selection = createRecordingSourceSelection({ catalog: { list: () => items, subscribe(listener) { notify = listener; return () => {}; } } });
  const off = observeRecordingSource(selection, { controller: () => ({ state: 'review', resultReleased: true }), cancel: () => { cancelled = true; }, status: value => { message = value; }, disposed: () => false });
  items = []; notify(); assert.equal(cancelled, false); assert.match(message, /released recording remains ready/); assert.equal(selection.snapshot().source, null);
  off(); selection.dispose();
});
