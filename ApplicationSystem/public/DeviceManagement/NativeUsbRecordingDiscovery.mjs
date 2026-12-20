// Projects observations from an explicitly supplied trusted client into the WAV
// catalog. It does not create a transport, discover devices itself or grant access.
export function createNativeUsbRecordingDiscovery({ client } = {}) {
  if (typeof client?.discover !== 'function') throw TypeError('A trusted native discovery client is required.');
  let entries = [], generation = 0, disposed = false; const listeners = new Set();
  const notify = () => { for (const listener of listeners) { try { listener(); } catch { /* Other observers must still be notified. */ } } };
  const catalog = Object.freeze({ list: () => disposed ? [] : [...entries], subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('An active catalog and listener are required.'); listeners.add(listener); return () => listeners.delete(listener); } });
  return Object.freeze({ catalog, enrollmentAvailable: typeof client.enroll === 'function',
    async refresh() {
      if (disposed) throw Error('USB discovery disposed.');
      const token = ++generation; entries = []; notify();
      const observations = await client.discover();
      if (disposed || generation !== token) throw Error('USB discovery was superseded.');
      if (!Array.isArray(observations) || observations.length > 4096) throw Error('Invalid USB inventory.');
      const ids = new Set();
      entries = observations.filter(item => item?.origin === 'physical' && typeof item.id === 'string' && item.id.startsWith('usbtmc-')).map(item => {
        if (!/^usbtmc-[a-f0-9]{48}$/.test(item.id) || item.instanceId !== `usbtmc-discovery:${item.id.slice(7)}` || ids.has(item.id) || typeof item.name !== 'string' || !item.name || item.name.length > 256 || item.availability !== 'needs-enrollment' || !Array.isArray(item.channels) || item.channels.length) throw Error('Invalid USB observation.');
        ids.add(item.id);
        if (item.diagnostic != null && (typeof item.diagnostic !== 'string' || item.diagnostic.length > 512)) throw Error('Invalid USB observation diagnostic.');
        return Object.freeze({ id: item.id, instanceId: item.instanceId, name: item.name, origin: 'physical', availability: 'needs-enrollment', channels: Object.freeze([]),
          connection: 'connected', operation: 'unknown', authorization: 'unknown', adapterImplemented: item.adapterImplemented === true,
          diagnostic: item.diagnostic || 'Discovered USBTMC endpoint; identity, access and acquisition authorization are not yet verified.' });
      });
      notify(); return catalog.list();
    },
    async enroll(source, instanceId) {
      if (disposed || typeof client.enroll !== 'function') throw Error('Trusted USB enrollment is not available.');
      const token = generation, selected = entries.find(item => item.id === source && item.instanceId === instanceId);
      if (!selected) throw Error('Select a current USB device first.');
      const devices = await client.enroll(source, instanceId);
      if (disposed || generation !== token) { await client.unenroll?.(); throw Error('USB selection changed during review.'); }
      if (!Array.isArray(devices) || !devices.length || devices.length > 32) { await client.unenroll?.(); throw Error('Enrollment did not produce a supported recording device.'); }
      return devices.length;
    },
    dispose() { if (disposed) return; disposed = true; generation++; entries = []; notify(); listeners.clear(); }
  });
}
