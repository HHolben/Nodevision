// Nodevision/ApplicationSystem/public/DeviceManagement/NativeRecordingCatalog.test.mjs
// This module tests native inventory projection and selected channel ownership.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeRecordingCatalog } from './NativeRecordingCatalog.mjs';

test('only available sampled-signal capabilities become native recording choices', async () => {
  let inventory = [{ id: 'scope', instanceId: 'scope:1', name: 'Test scope', origin: 'simulated', availability: 'available', adapterImplemented: true, channels: ['ch1', 'ch2'], channelUnits: ['V', 'V'] },
    { id: 'mic', instanceId: 'mic:1', name: 'Test microphone', origin: 'simulated', availability: 'available', adapterImplemented: true, channels: ['left', 'right'], channelUnits: ['normalized', 'normalized'] },
    { id: 'unavailable', instanceId: 'unavailable:1', name: 'Absent', availability: 'unavailable', adapterImplemented: true, channels: ['ch1'], channelUnits: ['V'] }];
  let closed = 0, updates = 0; const catalog = createNativeRecordingCatalog({ client: { inventory: async () => inventory, close: () => { closed++; } } });
  const unsubscribe = catalog.catalog.subscribe(() => { updates++; });
  try {
    await catalog.refresh(); assert.equal(catalog.catalog.list().length, 2); assert.equal(updates, 1);
    const scope = catalog.resolve('scope', 'scope:1'); assert.equal(scope.kind, 'scope');
    assert.deepEqual(scope.configure({ sampleRate: 250000000 }, { source: 'scope', instanceId: 'scope:1', channels: [1] }).channelIds, ['ch2']);
    assert.equal(catalog.resolve('scope', 'scope:replacement'), null);
    const mic = catalog.resolve('mic', 'mic:1'); assert.equal(mic.kind, 'microphone'); assert.deepEqual(mic.defaultChannels, [0, 1]);
    assert.throws(() => mic.configure({}, { source: 'mic', instanceId: 'mic:1', channels: [2] }), /selection changed/);
    inventory = inventory.filter(item => item.id !== 'mic'); await catalog.refresh(); assert.equal(catalog.resolve('mic', 'mic:1'), null); assert.equal(updates, 2);
  } finally { unsubscribe(); catalog.dispose(); }
  assert.equal(closed, 1); assert.deepEqual(catalog.catalog.list(), []);
});

test('malformed and ambiguous native inventory is rejected', async () => {
  const choice = { id: 'duplicate', instanceId: 'one', name: 'Device', availability: 'available', adapterImplemented: true, channels: ['a'], channelUnits: ['V'] };
  let inventory = [choice]; const catalog = createNativeRecordingCatalog({ client: { inventory: async () => inventory, close() {} } });
  try { await catalog.refresh(); assert.equal(catalog.catalog.list().length, 1); inventory = [choice, { ...choice, instanceId: 'two' }]; await assert.rejects(catalog.refresh(), /Invalid native recording capability/); assert.equal(catalog.catalog.list().length, 0); } finally { catalog.dispose(); }
});
