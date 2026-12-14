// Nodevision/ApplicationSystem/Instrumentation/native/LinuxUsbAudioDiscovery.test.mjs
// Verify restrictive ACL handling and USB inventory without inspecting hardware.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinuxUsbAudioDiscovery, matchingDeviceNumber, restrictedAudioAcl, restrictedAudioGroup, verifyNoOtherCaptureAccess } from './LinuxUsbAudioDiscovery.mjs';

const policy = { vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', device: 0, groupId: 456 };
const endpoint = { node: '/dev/snd/pcmC2D0c', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, nodeOwnerUid: 0, controlNode: '/dev/snd/controlC2', controlDevice: 1, controlInode: 4, controlNumber: 5, controlOwnerUid: 0, controlGroupId: 456, controlMode: 0o660, controlAcl: 'restricted', usbPath: '/sys/devices/usb1/1-1', interfacePath: '/sys/devices/usb1/1-1/1-1:1.0', driver: 'snd-usb-audio', busNumber: 1, usbDeviceNumber: 4, descriptorSha256: 'a'.repeat(64), vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', cardIndex: 2, device: 0, groupId: 456, mode: 0o660, acl: 'restricted' };
test('only an ACL with root owner, one group and no named entries is accepted', () => {
  assert.equal(restrictedAudioAcl('user::rw-\ngroup::rw-\nother::---\n'), true);
  assert.equal(restrictedAudioAcl('user::rw-\ngroup::rw-\nmask::rw-\nother::---\n'), true);
  for (const value of ['user::rw-\nuser:1000:rw-\ngroup::rw-\nmask::rw-\nother::---', 'user::rw-\ngroup::rw-\nother::r--', '', 'user::rw-\ngroup::rw-\nother::---\nother::---']) assert.equal(restrictedAudioAcl(value), false);
});
test('the restricted group rejects other primary or supplementary members', () => {
  const accounts = 'root:x:0:0:root:/root:/bin/sh\nprotected:x:123:123::/home/protected:/bin/sh\nordinary:x:124:124::/home/ordinary:/bin/sh\nthird:x:125:125::/home/third:/bin/sh\n';
  assert.equal(restrictedAudioGroup('nodevision-mic:x:456:protected\n', accounts, 456, 123, 124), true);
  assert.equal(restrictedAudioGroup('nodevision-mic:x:456:protected,third\n', accounts, 456, 123, 124), false);
  assert.equal(restrictedAudioGroup('nodevision-mic:x:456:protected\n', accounts.replace('third:x:125:125:', 'third:x:125:456:'), 456, 123, 124), false);
  assert.equal(restrictedAudioGroup('other:x:456:protected\n', accounts, 456, 123, 124), false);
});
test('device nodes must have the major and minor numbers reported by sysfs', () => {
  assert.equal(matchingDeviceNumber((116 << 8) | 17, '116:17'), true);
  assert.equal(matchingDeviceNumber((116 << 8) | 17, '116:18'), false);
  assert.equal(matchingDeviceNumber(-1, '116:17'), false);
  assert.equal(matchingDeviceNumber(0, '1:2\n3:4'), false);
});
test('discovery performs membership verification and rejects disconnected or ambiguous identities', async () => {
  let names = ['pcmC2D0c'], identities = [endpoint], checks = 0;
  const discovery = createLinuxUsbAudioDiscovery({ policy, protectedUid: 123, ordinaryUid: 124,
    list: async () => names, inspectEndpoint: async name => identities.find(item => item.node.endsWith(name)), verifyMembership: async () => { checks++; }, verifyIsolation: async () => {} });
  assert.deepEqual(await discovery.observe(), endpoint); assert.equal(checks, 1);
  names = []; await assert.rejects(discovery.observe(), /unavailable/);
  names = ['pcmC2D0c', 'pcmC3D0c']; identities = [endpoint, { ...endpoint, node: '/dev/snd/pcmC3D0c', cardIndex: 3, usbPath: '/sys/devices/usb1/1-2' }];
  await assert.rejects(discovery.observe(), /ambiguous/);
});
test('the protected identity must not have access to another capture device', async () => {
  const names = ['pcmC2D0c', 'pcmC3D0c'];
  await verifyNoOtherCaptureAccess(names, endpoint.node, async () => { throw Object.assign(Error('denied'), { code: 'EACCES' }); });
  await assert.rejects(verifyNoOtherCaptureAccess(names, endpoint.node, async () => {}), /another audio/);
  await assert.rejects(verifyNoOtherCaptureAccess(names, endpoint.node, async () => { throw Object.assign(Error('gone'), { code: 'ENOENT' }); }), /changed/);
});
