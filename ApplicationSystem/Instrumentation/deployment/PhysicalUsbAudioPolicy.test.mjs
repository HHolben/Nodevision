// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalUsbAudioPolicy.test.mjs
// Test optional trusted USB audio configuration and change detection with fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPhysicalUsbAudioPolicy, assertPhysicalUsbAudioPolicy } from './PhysicalUsbAudioPolicy.mjs';
import { usbAudioAlsaConfig } from '../native/UsbAudioBinding.mjs';

const policy = { vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', device: 0, groupId: 456 };
test('the policy and ALSA configuration are optional, exact and revalidated', async () => {
  let files = new Map();
  const read = async path => { if (!files.has(path)) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return files.get(path); };
  assert.equal(await readPhysicalUsbAudioPolicy({ read }), null); await assertPhysicalUsbAudioPolicy(null, { read });
  files.set('/etc/nodevision-instrumentation/usb-audio-policy.json', Buffer.from(JSON.stringify(policy)));
  await assert.rejects(readPhysicalUsbAudioPolicy({ read }), /missing/);
  files.set('/etc/nodevision-instrumentation/usb-audio-alsa.conf', Buffer.from(usbAudioAlsaConfig(policy)));
  const expected = await readPhysicalUsbAudioPolicy({ read }); assert.deepEqual(expected.policy, policy);
  await assertPhysicalUsbAudioPolicy(expected, { read }); await assert.rejects(assertPhysicalUsbAudioPolicy(null, { read }), /changed/);
  files.set('/etc/nodevision-instrumentation/usb-audio-alsa.conf', Buffer.from('pcm.default { type hw card 0 }\n'));
  await assert.rejects(assertPhysicalUsbAudioPolicy(expected, { read }), /differs/);
  files.set('/etc/nodevision-instrumentation/usb-audio-policy.json', Buffer.from('{"invalid":true}'));
  await assert.rejects(readPhysicalUsbAudioPolicy({ read }), /invalid/);
});
