// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativeTekUsbTmc.mjs
// This module composes Linux USBTMC discovery and reviewed Tek enrollment.
import { createLinuxUsbTmcDiscovery } from '../LinuxUsbTmcDiscovery.mjs';
import { createLinuxUsbTmcEndpointOpener } from '../LinuxUsbTmcDescriptorOperations.mjs';
import { createUsbTmcDiscoveryProvider } from './UsbTmcDiscoveryProvider.mjs';
import { createNativeTekUsbTmcEnrollment } from './NativeTekUsbTmcEnrollment.mjs';

// Neither construction nor discovery opens an endpoint. All enrollment and
// acquisition decisions remain in the protected host, not this provider.
export function createLinuxNativeTekUsbTmc({ active, discovery = createLinuxUsbTmcDiscovery(), makeOpener = createLinuxUsbTmcEndpointOpener } = {}) {
  if (typeof active !== 'function' || typeof makeOpener !== 'function') throw TypeError('Trusted host policy is required.');
  const observations = createUsbTmcDiscoveryProvider({ discovery }); let disposed = false; const handles = new Set();
  async function checked(source, instanceId) {
    if (disposed || active() !== true) throw Error('Protected USBTMC host unavailable.');
    const endpoint = await observations.resolveCandidate(source, instanceId);
    if (disposed || active() !== true || endpoint.vendor !== '0699' || endpoint.product !== '039b' || endpoint.driver !== 'usbtmc' || !/^[0-9a-f]{2}$/i.test(endpoint.interfaceNumber || '') || !/^[\x20-\x7e]{1,80}$/.test(endpoint.serial || '')) throw Error('Supported USBTMC identity is incomplete.');
    const candidates = observations.catalog.list().filter(item => item.adapterImplemented);
    for (const other of candidates) {
      if (other.id === source) continue;
      const current = await observations.resolveCandidate(other.id, other.instanceId);
      if (current.serial === endpoint.serial) throw Error('USB serial identity is ambiguous.');
    }
    if (disposed || active() !== true || await observations.resolveCandidate(source, instanceId) !== endpoint) throw Error('USB endpoint changed during identity verification.');
    return endpoint;
  }
  return Object.freeze({ catalog: observations.catalog, refresh: () => observations.refresh(), resolveCandidate: observations.resolveCandidate,
    async describeCandidate({ id, instanceId }) { const endpoint = await checked(id, instanceId); return { serial: endpoint.serial, vendor: endpoint.vendor, product: endpoint.product, model: 'Possible DPO2004B; verified by read-only identification during acquisition' }; },
    enroll({ source, instanceId, signal } = {}) {
      if (disposed || signal?.aborted) throw Error('USBTMC enrollment unavailable.');
      let cancelled = false, lease;
      const ready = (async () => {
        await checked(source, instanceId);
        if (cancelled || disposed || signal?.aborted || active() !== true) throw Error('USBTMC enrollment cancelled.');
        const endpointId = source.slice('usbtmc-'.length), openEndpoint = makeOpener({ discovery, endpointId, authorize: () => !cancelled && !disposed && !signal?.aborted && active() === true, deploymentAccepted: () => !cancelled && !disposed && !signal?.aborted && active() === true });
        lease = await createNativeTekUsbTmcEnrollment({ discovery, endpointId, openEndpoint });
        if (cancelled || disposed || signal?.aborted || active() !== true) { await lease.dispose(); lease = null; throw Error('USBTMC enrollment cancelled.'); }
        return lease;
      })();
      const handle = Object.freeze({ ready, async dispose() { cancelled = true; try { await ready; } catch {} if (lease) { const old = lease; lease = null; await old.dispose(); } handles.delete(handle); } });
      handles.add(handle); return handle;
    },
    createProvider: observations.createProvider, configure: observations.configure,
    async dispose() { if (disposed) return; disposed = true; const results = await Promise.allSettled([...handles].map(handle => handle.dispose())); observations.dispose(); if (results.some(item => item.status === 'rejected')) throw Error('USBTMC cleanup is unconfirmed.'); }
  });
}
