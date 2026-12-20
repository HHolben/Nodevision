// Discovery-only projection. The host must explicitly supply a discovery backend;
// refreshing observes metadata but never opens a device or grants acquisition rights.
export function createUsbTmcDiscoveryProvider({ discovery } = {}) {
  if (typeof discovery?.refresh !== 'function' || typeof discovery?.dispose !== 'function') throw TypeError('An injected USBTMC discovery backend is required.');
  let entries = [], disposed = false, generation = 0; const listeners = new Set();
  const notify = () => { for (const listener of listeners) { try { listener(); } catch { /* An observer cannot stop invalidation. */ } } };
  const catalog = Object.freeze({
    list() { return disposed ? [] : [...entries]; },
    subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('An active catalog and listener are required.'); listeners.add(listener); return () => listeners.delete(listener); }
  });
  return Object.freeze({ catalog,
    async refresh() {
      if (disposed) throw Error('USB discovery is unavailable.');
      const token = ++generation; entries = []; notify();
      const devices = await discovery.refresh();
      if (disposed || token !== generation) throw Error('USB discovery was superseded.');
      if (!Array.isArray(devices) || devices.length > 4096) throw Error('Invalid USB discovery response.');
      const ids = new Set();
      entries = devices.map(device => {
        if (!device || typeof device.id !== 'string' || !/^[a-f0-9]{48}$/.test(device.id) || ids.has(device.id) || !/^[0-9a-f]{4}$/.test(device.vendor || '') || !/^[0-9a-f]{4}$/.test(device.product || '')) throw Error('Invalid USB discovery identity.');
        ids.add(device.id);
        // The protected native host uses this marker to check all candidate
        // serials before enrollment. It is not an authorization or readiness claim.
        const possibleTek = device.vendor === '0699' && device.product === '039b';
        const descriptor = [device.manufacturer, device.model].filter(value => typeof value === 'string' && /^[\x20-\x7e]{1,256}$/.test(value)).join(' ').slice(0, 180);
        const access = device.access === 'permission-denied' ? 'Device permissions do not allow read/write access.' : device.access === 'accessible' ? 'Device permissions allow read/write access.' : 'Device access has not been verified.';
        const driver = device.driver === 'usbtmc' ? 'USBTMC driver detected.' : 'USBTMC driver status is unknown.';
        return Object.freeze({ id: `usbtmc-${device.id}`, instanceId: `usbtmc-discovery:${device.id}`,
          name: `${descriptor || 'USB instrument'} (USB ${device.vendor}:${device.product})`,
          origin: 'physical', availability: 'needs-enrollment', connection: 'connected', operation: 'unknown', authorization: 'unknown',
          adapterImplemented: possibleTek, channels: Object.freeze([]),
          diagnostic: `${driver} ${access} Discovery does not authorize instrument communication or recording.` });
      });
      notify(); return catalog.list();
    },
    async resolveCandidate(source, instanceId) {
      if (disposed || typeof discovery.resolve !== 'function') throw Error('USB candidate resolution unavailable.');
      const entry = entries.find(item => item.id === source && item.instanceId === instanceId);
      if (!entry) throw Error('USB candidate is stale.');
      return discovery.resolve(source.slice('usbtmc-'.length));
    },
    // Discovery is not an acquisition provider: no client can open it by selecting a row.
    createProvider() { throw Error('A discovered endpoint requires trusted enrollment.'); },
    configure() { throw Error('A discovered endpoint requires trusted enrollment.'); },
    dispose() { if (disposed) return; disposed = true; generation++; entries = []; discovery.dispose(); notify(); listeners.clear(); }
  });
}
