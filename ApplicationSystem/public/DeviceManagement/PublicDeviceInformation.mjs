// Nodevision/ApplicationSystem/public/DeviceManagement/PublicDeviceInformation.mjs
// This module exposes only general platform support information when workspace consumer identity has not been established.

export function createPublicDeviceInformation(consumer) {
  const denied = () => { throw new Error('Device inventory requires an authenticated and authorized workspace consumer'); };
  return Object.freeze({
    providers() {
      return consumer.providers().map(provider => ({ id: provider.id, name: provider.name, modes: [...provider.modes], availability: provider.availability }));
    },
    status: denied, refresh: denied, cancel: denied, get: denied, list: denied, query: denied, queryChannels: denied, subscribe: denied
  });
}
