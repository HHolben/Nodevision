// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.test.mjs
// This module verifies recording selection isolation, channel validation, locking, and disposal without starting an acquisition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRecordingSourceSelection } from './RecordingSourceSelection.mjs';

test('source and channel changes are scoped, validated, and blocked during acquisition', () => {
  const a = createRecordingSourceSelection(), b = createRecordingSourceSelection(); let changes = 0;
  const unsubscribe = a.subscribe(() => changes++);
  a.select('scope'); a.selectChannels([1, 0, 1]);
  assert.deepEqual(a.snapshot().channels, [0, 1]); assert.equal(b.snapshot().source, 'generator');
  assert.throws(() => a.select('unknown'), /unavailable/); assert.throws(() => a.selectChannels([]), /at least one/);
  assert.throws(() => a.selectChannels([2]), /available/); a.setLocked(true);
  assert.throws(() => a.select('generator'), /unavailable/); a.setLocked(false); a.select('generator');
  assert.deepEqual(a.snapshot().channels, [0]); assert.equal(changes, 5);
  unsubscribe(); a.dispose(); assert.throws(() => a.select('scope'), /unavailable/); assert.equal(b.snapshot().disposed, false); b.dispose();
});

test('catalog disappearance invalidates selection and a reused source ID does not silently select a new instance', () => {
  let items = [{ id: 'generator', instanceId: 'first', name: 'Generator', availability: 'available', channels: ['out'] }], notify;
  const catalog = { list: () => items, subscribe(listener) { notify = listener; return () => { notify = null; }; } };
  const selection = createRecordingSourceSelection({ catalog }); const events = []; selection.subscribe(event => events.push(event));
  selection.setLocked(true); items = []; notify();
  assert.equal(selection.snapshot().source, null); assert.deepEqual(selection.snapshot().channels, []); assert.equal(events.at(-1).type, 'invalidated');
  items = [{ id: 'generator', instanceId: 'replacement', name: 'Replacement', availability: 'available', channels: ['out'] }]; notify();
  assert.equal(selection.snapshot().source, null); assert.throws(() => selection.select('generator'), /unavailable/);
  selection.setLocked(false); selection.select('generator'); assert.equal(selection.snapshot().source, 'generator');
  items = [{ ...items[0], availability: 'disconnected' }]; notify(); assert.equal(selection.snapshot().source, null);
  assert.throws(() => selection.select('generator'), /unavailable/);
  items = [{ ...items[0], availability: 'available' }]; notify(); selection.select('generator'); const generation = selection.snapshot().generation;
  items = [{ ...items[0], instanceId: 'third' }]; assert.equal(selection.snapshot().source, null); assert.ok(selection.snapshot().generation > generation);
  items = [{ ...items[0], channels: ['left', 'right'] }]; selection.select('generator'); selection.selectChannels([1]);
  items = [{ ...items[0], channels: ['right', 'left'] }]; notify(); assert.equal(selection.snapshot().source, null, 'channel reordering cannot silently select another input');
  items = [items[0], { ...items[0], instanceId: 'duplicate' }]; assert.throws(() => selection.select('generator'), /unavailable/);
  selection.dispose(); assert.equal(notify, null);
});
