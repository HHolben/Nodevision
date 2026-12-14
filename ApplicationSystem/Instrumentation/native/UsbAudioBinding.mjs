// Nodevision/ApplicationSystem/Instrumentation/native/UsbAudioBinding.mjs
// Validate a restricted USB capture identity without treating enumeration as authority.

const keys = ['vendor', 'product', 'serial', 'cardId', 'device', 'groupId'];
export function parseUsbAudioPolicy(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key)) ||
      !/^[0-9a-f]{4}$/.test(value.vendor || '') || !/^[0-9a-f]{4}$/.test(value.product || '') || !/^[A-Za-z0-9._-]{1,64}$/.test(value.serial || '') ||
      !/^[A-Za-z0-9_-]{1,15}$/.test(value.cardId || '') || !Number.isSafeInteger(value.device) || value.device < 0 || value.device > 31 ||
      !Number.isSafeInteger(value.groupId) || value.groupId < 1) throw Error('USB audio policy is malformed.');
  return Object.freeze({ ...value });
}

export function usbAudioAlsaConfig(policy) {
  const value = parseUsbAudioPolicy(policy);
  // The entire ALSA configuration is generated from a root-controlled policy;
  // no default, plug, PulseAudio or unrelated hardware endpoint is included.
  return `pcm.nv_usb_capture { type hw card "${value.cardId}" device ${value.device} hint { show on description "Nodevision reviewed USB microphone" } }\n`;
}

const liveKeys = ['node', 'nodeDevice', 'nodeInode', 'deviceNumber', 'nodeOwnerUid', 'controlNode', 'controlDevice', 'controlInode', 'controlNumber', 'controlOwnerUid', 'controlGroupId', 'controlMode', 'controlAcl', 'usbPath', 'interfacePath', 'driver', 'busNumber', 'usbDeviceNumber', 'descriptorSha256', 'vendor', 'product', 'serial', 'cardId', 'cardIndex', 'device', 'groupId', 'mode', 'acl'];
export function selectUsbAudioEndpoint(policy, observations) {
  const selected = parseUsbAudioPolicy(policy);
  if (!Array.isArray(observations) || observations.length > 1024) throw Error('USB audio inventory is malformed.');
  const matches = observations.filter(item => item?.vendor === selected.vendor && item?.product === selected.product && item?.serial === selected.serial);
  if (!matches.length) throw Error('Enrolled USB microphone is physically unavailable.');
  if (new Set(matches.map(item => item.usbPath)).size !== 1) throw Error('USB microphone identity is ambiguous.');
  const endpoints = matches.filter(item => item.cardId === selected.cardId && item.device === selected.device);
  if (endpoints.length !== 1) throw Error('Configured ALSA capture endpoint is unavailable or ambiguous.');
  const endpoint = endpoints[0];
  if (!/^\/dev\/snd\/pcmC(?:0|[1-9][0-9]{0,3})D(?:0|[1-9][0-9]?)c$/.test(endpoint.node || '') ||
      !/^\/sys\/devices\//.test(endpoint.usbPath || '') || !endpoint.interfacePath?.startsWith(`${endpoint.usbPath}/`) || endpoint.nodeOwnerUid !== 0 ||
      !Number.isSafeInteger(endpoint.busNumber) || endpoint.busNumber < 1 || !Number.isSafeInteger(endpoint.usbDeviceNumber) || endpoint.usbDeviceNumber < 1 || !/^[a-f0-9]{64}$/.test(endpoint.descriptorSha256 || '') ||
      endpoint.driver !== 'snd-usb-audio' || !Number.isSafeInteger(endpoint.cardIndex) || endpoint.cardIndex < 0 ||
      endpoint.node !== `/dev/snd/pcmC${endpoint.cardIndex}D${selected.device}c` || ![endpoint.nodeDevice, endpoint.nodeInode, endpoint.deviceNumber].every(Number.isSafeInteger) ||
      endpoint.controlNode !== `/dev/snd/controlC${endpoint.cardIndex}` || ![endpoint.controlDevice, endpoint.controlInode, endpoint.controlNumber].every(Number.isSafeInteger) || endpoint.controlOwnerUid !== 0 || endpoint.controlGroupId !== selected.groupId || endpoint.controlMode !== 0o660 || endpoint.controlAcl !== 'restricted' ||
      endpoint.groupId !== selected.groupId || endpoint.mode !== 0o660 || endpoint.acl !== 'restricted') throw Error('USB audio endpoint identity or restricted access is invalid.');
  return Object.freeze(Object.fromEntries(liveKeys.map(key => [key, endpoint[key]])));
}

export function sameUsbAudioEndpoint(expected, actual) {
  return Boolean(expected && actual && liveKeys.every(key => expected[key] === actual[key]));
}
