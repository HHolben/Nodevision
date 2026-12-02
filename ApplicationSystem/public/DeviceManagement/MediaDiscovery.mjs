// Nodevision/ApplicationSystem/public/DeviceManagement/MediaDiscovery.mjs
// This module passively enumerates browser media endpoints and observes device-change notifications without requesting capture or output.

import { mediaObservation } from './MediaObservations.mjs';

export function createMediaDiscovery(environment = globalThis) {
  const media = environment.navigator?.mediaDevices;
  const secure = environment.isSecureContext !== false;
  let disposed = false;
  const selection = typeof environment.HTMLMediaElement?.prototype?.setSinkId === 'function' ? 'supported' : 'unsupported';
  const info = Object.freeze({ id: 'browser.media', name: 'Browser media endpoints', modes: ['passive', 'previously-authorized'],
    origins: ['unknown'], transports: [], requirements: ['secure context', 'fully active visible document'],
    interaction: 'none for passive enumeration', permission: 'platform visibility may be restricted',
    limitations: ['Enumeration may omit devices or labels.', 'Endpoint origin and physical transport are unknown.', 'Output selection support does not imply permission.'],
    deviceChange: Boolean(media?.addEventListener && 'ondevicechange' in media), outputSelection: selection });
  return {
    info,
    availability() {
      if (!secure) return 'unsupported';
      return typeof media?.enumerateDevices === 'function' ? 'available' : 'unsupported';
    },
    async enumerate() {
      if (disposed) return { status: 'disposed', observations: [], complete: false };
      if (this.availability() !== 'available') return { status: 'unsupported', observations: [], complete: false };
      if (environment.document?.visibilityState && environment.document.visibilityState !== 'visible') return { status: 'unavailable', observations: [], complete: false };
      try {
        const devices = await media.enumerateDevices();
        if (disposed) return { status: 'disposed', observations: [], complete: false };
        if (!Array.isArray(devices)) return { status: 'provider-failure', observations: [], complete: false };
        const observations = []; let invalid = 0; let hidden = false;
        for (const device of devices) {
          const item = mediaObservation(device, selection);
          if (!item) { invalid++; continue; }
          if (!device.label) hidden = true;
          observations.push(item);
        }
        return { status: invalid ? 'incomplete' : observations.length ? (hidden ? 'incomplete' : 'success') : 'empty', observations,
          complete: invalid === 0, visibilityComplete: false, hiddenDetails: hidden, skipped: invalid };
      } catch (error) {
        const statuses = { NotAllowedError: 'permission-denied', SecurityError: 'permission-denied', AbortError: 'cancelled', NotFoundError: 'unavailable', NotReadableError: 'temporary-failure' };
        return { status: statuses[error?.name] || 'temporary-failure', observations: [], complete: false };
      }
    },
    subscribe(listener) {
      if (!media?.addEventListener) return () => {};
      media.addEventListener('devicechange', listener);
      return () => media.removeEventListener('devicechange', listener);
    },
    dispose() { disposed = true; }
  };
}
