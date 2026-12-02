// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryCoordinator.mjs
// This module coordinates provider discovery requests, cancellation, status reporting, and stale-result suppression.

import { copyJson } from './ValidateValue.mjs';

const successful = new Set(['success', 'incomplete', 'empty']);
const statuses = new Set([...successful, 'unsupported', 'unavailable', 'interaction-required', 'permission-required', 'permission-denied', 'cancelled', 'temporary-failure', 'provider-failure', 'disposed']);

export function createDiscoveryCoordinator() {
  const providers = new Map();
  let disposed = false;
  function get(id) {
    if (disposed) throw new Error('discovery is disposed');
    const record = providers.get(id);
    if (!record) throw new Error('unknown discovery provider');
    return record;
  }
  async function refresh(id, mode = 'passive') {
    const record = get(id);
    if (!['passive', 'previously-authorized'].includes(mode) || !record.provider.info.modes.includes(mode)) return { status: 'unsupported', count: 0 };
    const sequence = ++record.sequence;
    let result;
    try { result = await record.provider.enumerate(mode); }
    catch { result = { status: 'provider-failure', observations: [], complete: false }; }
    if (disposed || record.disposed) return { status: 'disposed', count: 0 };
    if (sequence !== record.sequence) return { status: record.cancelled === sequence ? 'cancelled' : 'superseded', count: 0 };
    let status = statuses.has(result?.status) ? result.status : 'provider-failure';
    let count = 0; let invalid = 0;
    if (successful.has(status) && Array.isArray(result.observations)) {
      try {
        const applied = record.reconciler.reconcile(result.observations, result.complete === true);
        count = applied.accepted; invalid = applied.invalid;
        if (invalid) status = 'incomplete';
      } catch { status = 'provider-failure'; }
    } else if (successful.has(status)) status = 'provider-failure';
    record.status = { providerId: id, status, count, invalid, visibilityComplete: result?.visibilityComplete === true,
      hiddenDetails: result?.hiddenDetails === true, skipped: Number.isSafeInteger(result?.skipped) ? result.skipped : 0 };
    return copyJson(record.status);
  }
  return {
    register(provider, reconciler) {
      if (disposed || providers.has(provider.info.id)) throw new Error('discovery provider unavailable or duplicate');
      providers.set(provider.info.id, { provider, reconciler, sequence: 0, cancelled: 0, disposed: false, status: { providerId: provider.info.id, status: 'not-started', count: 0 } });
    },
    list() { if (disposed) return []; return [...providers.values()].map(record => ({ ...copyJson(record.provider.info), availability: record.provider.availability() })); },
    status(id) { return copyJson(get(id).status); },
    refresh,
    cancel(id) { const record = get(id); record.cancelled = record.sequence; record.sequence++; },
    remove(id) {
      const record = get(id); record.disposed = true; record.sequence++; record.provider.dispose(); record.reconciler.clear(); providers.delete(id);
    },
    dispose() {
      if (disposed) return;
      for (const id of [...providers.keys()]) this.remove(id);
      disposed = true;
    }
  };
}
