// Nodevision/ApplicationSystem/public/DeviceManagement/AuthorizedRecordingCatalog.test.mjs
// Exercise the recording projection against a real scoped DMS service using fake media only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { mediaAuthorizationOperation } from './MediaAuthorization.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';

test('scoped inventory projects enrollment, channel changes, disappearance and revocation into selection invalidation', async () => {
  const fake = mediaFixture(); fake.environment.navigator.userActivation = { isActive: true };
  fake.set([endpoint('audioinput', 'specific', 'Fake microphone'), endpoint('audiooutput', 'out', 'Fake speaker')]);
  fake.media.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
  const service = createApplicationDeviceService(fake.environment), admin = service.trusted.permissionAdmin;
  const session = admin.createSession('protected test'), principal = admin.createPrincipal(session, 'catalog owner');
  const consumer = service.trusted.createBoundConsumer(principal, 'browser.media');
  try {
    assert.throws(() => createAuthorizedRecordingCatalog(consumer), /denied/);
    admin.decide(consumer.requestDiscovery(), 'granted');
    const inventory = admin.decide(consumer.requestInventory(), 'granted').ruleId;
    const catalog = createAuthorizedRecordingCatalog(consumer), selection = createRecordingSourceSelection({ catalog });
    const events = []; selection.subscribe(event => events.push(event));
    await consumer.refresh();
    assert.equal(catalog.list().length, 1); const initial = catalog.list()[0];
    assert.equal(initial.availability, 'needs-enrollment'); assert.throws(() => selection.select(initial.id), /unavailable/);
    admin.decide(service.consumer.permissions.request(principal, mediaAuthorizationOperation('audio'), { duration: 'once' }), 'granted');
    assert.equal((await service.trusted.authorizeMedia(principal, 'audio')).status, 'platform-granted');
    service.trusted.configureMicrophone(principal, initial.id, 2);
    assert.deepEqual(catalog.list()[0].channels, ['input-1', 'input-2']);
    selection.select(initial.id); selection.selectChannels([1]);
    service.trusted.configureMicrophone(principal, initial.id, 1);
    assert.equal(selection.snapshot().source, null); assert.equal(events.at(-1).type, 'invalidated');
    selection.select(initial.id); fake.set([]); await consumer.refresh();
    assert.equal(selection.snapshot().source, null); assert.equal(catalog.list()[0].availability, 'unavailable');
    fake.set([endpoint('audioinput', 'specific', 'Fake microphone')]); await consumer.refresh();
    const replacement = catalog.list()[0]; assert.notEqual(replacement.id, initial.id);
    service.trusted.configureMicrophone(principal, replacement.id, 1); selection.select(replacement.id);
    admin.revoke(inventory); await Promise.resolve();
    assert.deepEqual(catalog.list(), []); assert.equal(selection.snapshot().source, null);
    assert.equal(events.at(-1).type, 'invalidated'); assert.throws(() => consumer.list(), /denied/);
    selection.dispose(); catalog.dispose();
  } finally { service.dispose(); }
});

test('runtime capability and channel readiness changes invalidate an active selection', () => {
  let notify;
  const item = { descriptorRevision: 1, descriptor: { identity: { providerId: 'test', runtimeId: 'input' }, name: 'Input', origin: 'simulated', channels: [
    { id: 'ch1', direction: 'input', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }
  ] }, state: { availability: 'available', connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: [{ id: 'ch1', availability: 'available' }] } };
  const catalog = createAuthorizedRecordingCatalog({ list: () => [item], subscribe(fn) { notify = fn; return () => {}; } });
  const selection = createRecordingSourceSelection({ catalog }); selection.select('input');
  item.state.capabilities[0].status = 'unsupported'; notify({ type: 'device.state-changed' });
  assert.equal(selection.snapshot().source, null); assert.equal(catalog.list()[0].availability, 'unsupported');
  item.state.capabilities[0].status = 'available'; selection.select('input');
  item.state.channels[0].availability = 'unavailable'; notify({ type: 'device.state-changed' });
  assert.equal(selection.snapshot().source, null); assert.equal(catalog.list()[0].availability, 'unavailable');
  item.descriptor.endpoint = { kind: 'audioinput', defaultRole: 'unknown' }; item.descriptor.channels = [];
  assert.equal(catalog.list()[0].availability, 'unsupported'); assert.throws(() => selection.select('input'), /unavailable/);
  selection.dispose(); catalog.dispose();
});
