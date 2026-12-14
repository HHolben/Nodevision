// Nodevision/ApplicationSystem/Instrumentation/native/NativePortAudioDiscovery.mjs
// This module observes PortAudio inputs and creates host-reviewed enrollment handles.
import { randomBytes } from 'node:crypto';
import { portAudioObservation } from '../../public/DeviceManagement/PortAudioObservation.mjs';
import { createNativePortAudioEnrollment } from './NativePortAudioEnrollment.mjs';

// The host owns enumeration, the worker launcher, peer authentication and review.
// Merely creating or refreshing this provider never starts an input stream.
export function createNativePortAudioDiscovery({ enumerate, spawnProcess, workerPath, monitorFactory } = {}) {
  if (typeof enumerate !== 'function' || typeof spawnProcess !== 'function' || typeof workerPath !== 'string' || !workerPath.startsWith('/')) throw TypeError('Trusted PortAudio host dependencies are required.');
  let disposed = false, generation = 0, entries = new Map(); const listeners = new Set(), leases = new Set();
  const notify = () => { for (const listener of [...listeners]) { try { listener(); } catch {} } };
  const read = async () => {
    const listing = await enumerate();
    if (!listing || listing.backend !== 'PortAudio / python-sounddevice' || !Array.isArray(listing.devices) || listing.devices.length > 1024) throw Error('Invalid PortAudio inventory.');
    const indices = new Set();
    for (const device of listing.devices) { portAudioObservation(device); if (indices.has(device.index)) throw Error('Duplicate PortAudio index.'); indices.add(device.index); }
    return listing;
  };
  const catalog = Object.freeze({ list: () => disposed ? [] : [...entries.values()].map(entry => entry.choice),
    subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('An active catalog and listener are required.'); listeners.add(listener); return () => listeners.delete(listener); } });
  async function resolve(source, instanceId) {
    const entry = entries.get(source), token = generation;
    if (disposed || !entry || entry.choice.instanceId !== instanceId) throw Error('PortAudio selection is stale.');
    const listing = await read(), current = listing.devices.find(item => item.index === entry.selection.index);
    const matches = listing.devices.filter(item => item.name === entry.selection.name && item.host_api === entry.selection.host_api && item.max_input_channels > 0);
    if (disposed || generation !== token || entries.get(source) !== entry || !current || matches.length !== 1 || ['name', 'host_api', 'max_input_channels', 'max_output_channels', 'default_sample_rate'].some(key => current[key] !== entry.selection[key]) || current.max_input_channels < 1 || ['unavailable', 'disconnected', 'lost'].includes(current.availability) || ['disconnected', 'lost'].includes(current.connection)) throw Error('PortAudio input changed, is ambiguous or disappeared.');
    return Object.freeze({ ...entry.selection });
  }
  return Object.freeze({ catalog,
    async refresh() {
      if (disposed) throw Error('PortAudio discovery is disposed.');
      const token = ++generation; entries = new Map(); notify();
      let listing;
      try { listing = await read(); }
      catch (error) { for (const lease of leases) lease.dispose(); leases.clear(); throw error; }
      if (disposed || token !== generation) throw Error('PortAudio discovery was superseded.');
      for (const selection of listing.devices.filter(device => device.max_input_channels > 0)) {
        const id = `portaudio-${randomBytes(24).toString('hex')}`;
        const choice = Object.freeze({ id, instanceId: `portaudio-observation:${id}`, name: selection.name, origin: 'unknown', availability: 'needs-enrollment',
          connection: 'unknown', operation: 'unknown', authorization: 'unknown', adapterImplemented: false, channels: Object.freeze([]),
          diagnostic: 'PortAudio input observation; identity and authorization require trusted review.' });
        entries.set(id, { choice, selection: Object.freeze({ ...selection }) });
      }
      for (const lease of leases) { try { lease.reconcile(listing); } catch { lease.dispose(); leases.delete(lease); } }
      notify(); return catalog.list();
    },
    resolveCandidate: resolve,
    enroll({ source, instanceId, signal } = {}) {
      if (disposed || signal?.aborted) throw Error('PortAudio enrollment is unavailable.');
      let lease, cancelled = false;
      const ready = (async () => {
        const selection = await resolve(source, instanceId);
        if (cancelled || disposed || signal?.aborted) throw Error('PortAudio enrollment was cancelled.');
        lease = createNativePortAudioEnrollment({ selection, enumerate: read, spawnProcess, workerPath, monitorFactory }); leases.add(lease);
        if (cancelled || disposed || signal?.aborted) { lease.dispose(); leases.delete(lease); throw Error('PortAudio enrollment was cancelled.'); }
        return lease;
      })();
      return Object.freeze({ ready, dispose() { cancelled = true; if (lease) { leases.delete(lease); lease.dispose(); lease = null; } } });
    },
    createProvider() { throw Error('An observed input requires trusted enrollment.'); },
    configure() { throw Error('An observed input requires trusted enrollment.'); },
    dispose() { if (disposed) return; disposed = true; generation++; entries.clear(); for (const lease of leases) lease.dispose(); leases.clear(); notify(); listeners.clear(); }
  });
}
