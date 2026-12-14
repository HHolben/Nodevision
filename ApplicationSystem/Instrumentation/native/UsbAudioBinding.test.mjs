// Nodevision/ApplicationSystem/Instrumentation/native/UsbAudioBinding.test.mjs
// Exercise USB identity, configuration and access binding using synthetic observations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUsbAudioPolicy, selectUsbAudioEndpoint, sameUsbAudioEndpoint, usbAudioAlsaConfig } from './UsbAudioBinding.mjs';

const policy = { vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', device: 0, groupId: 456 };
const endpoint = { node: '/dev/snd/pcmC2D0c', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, nodeOwnerUid: 0, controlNode: '/dev/snd/controlC2', controlDevice: 1, controlInode: 4, controlNumber: 5, controlOwnerUid: 0, controlGroupId: 456, controlMode: 0o660, controlAcl: 'restricted', usbPath: '/sys/devices/usb1/1-1', interfacePath: '/sys/devices/usb1/1-1/1-1:1.0', driver: 'snd-usb-audio', busNumber: 1, usbDeviceNumber: 4, descriptorSha256: 'a'.repeat(64), vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', cardIndex: 2, device: 0, groupId: 456, mode: 0o660, acl: 'restricted' };

test('policy admits one exact device and produces one explicit ALSA endpoint', () => {
  assert.deepEqual(selectUsbAudioEndpoint(policy, [endpoint]), endpoint);
  const config = usbAudioAlsaConfig(policy); assert.match(config, /type hw card "USB1" device 0/); assert.doesNotMatch(config, /default|pulse|pipewire/);
  for (const change of [{ serial: '' }, { serial: 'a*' }, { cardId: 'a" }' }, { device: 32 }, { groupId: 0 }, { vendor: 'ABCD' }]) assert.throws(() => parseUsbAudioPolicy({ ...policy, ...change }));
});

test('identity, endpoint, permissions and duplicates fail closed', () => {
  for (const change of [{ vendor: 'ffff' }, { product: 'ffff' }, { serial: 'OTHER' }, { cardId: 'USB2' }, { device: 1 }, { groupId: 999 },
    { mode: 0o666 }, { acl: 'extended' }, { nodeOwnerUid: 1000 }, { controlAcl: 'extended' }, { controlGroupId: 999 }, { interfacePath: '/sys/devices/other/1-1:1.0' }, { driver: 'other' }, { node: '/dev/snd/pcmC3D0c' }]) {
    assert.throws(() => selectUsbAudioEndpoint(policy, [{ ...endpoint, ...change }]));
  }
  assert.throws(() => selectUsbAudioEndpoint(policy, [endpoint, { ...endpoint, usbPath: '/sys/devices/usb1/1-2' }]), /ambiguous/);
  assert.throws(() => selectUsbAudioEndpoint(policy, [endpoint, { ...endpoint }]), /ambiguous/);
  assert.throws(() => selectUsbAudioEndpoint(policy, []), /unavailable/);
});

test('index changes and reconnects require a fresh live review', () => {
  const first = selectUsbAudioEndpoint(policy, [endpoint]);
  const reordered = selectUsbAudioEndpoint(policy, [{ ...endpoint, cardIndex: 4, node: '/dev/snd/pcmC4D0c', controlNode: '/dev/snd/controlC4' }]);
  assert.equal(sameUsbAudioEndpoint(first, reordered), false);
  assert.equal(sameUsbAudioEndpoint(first, { ...first, nodeInode: 7 }), false);
  assert.equal(sameUsbAudioEndpoint(first, { ...first, usbDeviceNumber: 5 }), false);
  assert.equal(sameUsbAudioEndpoint(first, { ...first, descriptorSha256: 'b'.repeat(64) }), false);
  assert.equal(sameUsbAudioEndpoint(first, first), true);
});
