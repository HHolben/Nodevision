// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryFixtures.mjs
// This module supplies deterministic browser media API doubles without accessing hardware or browser permissions.

export function mediaFixture() {
  let items = [];
  let handler;
  let calls = 0;
  const media = {
    ondevicechange: null,
    enumerateDevices() { calls++; return Promise.resolve(items); },
    getUserMedia() { throw new Error('unexpected capture'); },
    selectAudioOutput() { throw new Error('unexpected output chooser'); },
    addEventListener(name, callback) { if (name === 'devicechange') handler = callback; },
    removeEventListener(name, callback) { if (name === 'devicechange' && handler === callback) handler = undefined; }
  };
  const environment = { isSecureContext: true, navigator: { mediaDevices: media }, HTMLMediaElement: class {} };
  return { environment, media, set(itemsNext) { items = itemsNext; }, change() { handler?.(); },
    get calls() { return calls; }, get listening() { return Boolean(handler); } };
}

export function endpoint(kind, deviceId, label = '', groupId = '') {
  return { kind, deviceId, label, groupId };
}
