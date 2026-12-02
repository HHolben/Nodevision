// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryEvents.mjs
// This module publishes detached device lifecycle notifications while isolating listeners and rejecting reentrant registry mutation.

import { copyJson } from './ValidateValue.mjs';

export function createRegistryEvents() {
  const listeners = new Set();
  let delivering = false;
  return {
    assertMutable() { if (delivering) throw new Error('registry: mutation during event delivery is not supported'); },
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('listener must be a function');
      if (listeners.size >= 256) throw new RangeError('registry subscriber limit reached');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(event) {
      delivering = true;
      try {
        for (const listener of [...listeners]) {
          try { listener(copyJson(event)); } catch { /* A subscriber cannot roll back committed state. */ }
        }
      } finally { delivering = false; }
    },
    protect(callback) {
      delivering = true;
      try { return callback(); } finally { delivering = false; }
    },
    clear() { listeners.clear(); }
  };
}
