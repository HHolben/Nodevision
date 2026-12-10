// Explicit trusted engineering discovery; enumeration provides no authority or acquisition adapter.
import { createDiscoveryReconciler } from '../../ApplicationSystem/public/DeviceManagement/DiscoveryReconcile.mjs';
import { portAudioObservation } from './PortAudioObservation.mjs';

export function registerPortAudioDiscovery(trusted, enumerate) {
  if (!trusted?.registryAdmin || !trusted?.discovery || typeof enumerate !== 'function') throw TypeError('Trusted discovery and enumeration function are required');
  const id = 'engineering.portaudio';
  const handle = trusted.registryAdmin.registerProvider({ id, name: 'PortAudio engineering observation', interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  let disposed = false;
  try {
    handle.registerAdapter({ id: 'observation', name: 'PortAudio enumeration only', interfaceVersion: '1.0' });
    const provider = {
      info: Object.freeze({ id, name: 'PortAudio engineering observation', modes: ['passive'], origins: ['unknown'], transports: [], requirements: ['explicit trusted registration'], interaction: 'manual refresh', permission: 'not established', limitations: ['PortAudio indices and names are not stable or authenticated identities.', 'Enumeration grants no acquisition authority.'] }),
      availability: () => disposed ? 'unsupported' : 'available',
      async enumerate() {
        if (disposed) return { status: 'disposed', observations: [], complete: false };
        const listing = await enumerate();
        if (disposed) return { status: 'disposed', observations: [], complete: false };
        if (!listing || listing.backend !== 'PortAudio / python-sounddevice' || !Array.isArray(listing.devices) || listing.devices.length > 1024) throw TypeError('Invalid PortAudio listing');
        const observations = [], seen = new Set(); let skipped = 0;
        for (const item of listing.devices) {
          try {
            const observation = portAudioObservation(item);
            if (seen.has(item.index)) throw TypeError('Duplicate PortAudio index');
            seen.add(item.index); observations.push(observation);
          } catch { skipped++; }
        }
        return { status: skipped ? 'incomplete' : observations.length ? 'success' : 'empty', observations, complete: skipped === 0, visibilityComplete: false, skipped };
      },
      dispose() { if (!disposed) { disposed = true; handle.deregister(); } }
    };
    trusted.discovery.register(provider, createDiscoveryReconciler(handle, 'observation'));
  } catch (error) { handle.deregister(); throw error; }
  return Object.freeze({ dispose() { if (!disposed) trusted.discovery.remove(id); } });
}
