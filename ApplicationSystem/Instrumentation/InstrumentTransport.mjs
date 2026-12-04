// Nodevision/ApplicationSystem/Instrumentation/InstrumentTransport.mjs
// This module bounds and serializes requests over an injected instrument transport; it never opens hardware.

export function createInstrumentTransport({ exchange, close }, { maxResponseBytes = 8_000_032, timeoutMs = 5000 } = {}) {
  if (typeof exchange !== 'function' || typeof close !== 'function' || !Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 1 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new TypeError('Invalid instrument transport');
  let state = 'ready', active, closePromise;
  function dispose() {
    if (closePromise) return closePromise;
    state = 'closed'; active?.abort();
    closePromise = Promise.resolve().then(close);
    return closePromise;
  }
  async function request(command, { signal, timeout = timeoutMs, limit = maxResponseBytes } = {}) {
    if (state !== 'ready') throw Error('Instrument transport is unavailable or busy.');
    if (typeof command !== 'string' || !/^[*A-Za-z0-9_:?]+$/.test(command) || command.length > 128 || !Number.isSafeInteger(limit) || limit < 1 || limit > maxResponseBytes || !Number.isSafeInteger(timeout) || timeout < 1 || timeout > 60000) throw TypeError('Invalid instrument request');
    if (signal?.aborted) throw Error('Instrument request cancelled.');
    state = 'busy'; const controller = new AbortController(); active = controller;
    const cancel = () => controller.abort(); signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, timeout);
    let onAbort;
    try {
      const cancelled = new Promise((resolve, reject) => { onAbort = () => reject(Error('Instrument request cancelled or timed out.')); controller.signal.addEventListener('abort', onAbort, { once: true }); });
      const response = await Promise.race([Promise.resolve().then(() => exchange(command, { signal: controller.signal, maxBytes: limit })), cancelled]);
      if (!(response instanceof Uint8Array) || response.byteLength > limit) throw Error('Invalid or oversized instrument response.');
      return response.slice();
    } catch (error) {
      await dispose(); throw error;
    } finally {
      clearTimeout(timer); signal?.removeEventListener('abort', cancel); controller.signal.removeEventListener('abort', onAbort); active = undefined;
      if (state !== 'closed') state = 'ready';
    }
  }
  return Object.freeze({ request, dispose, get state() { return state; } });
}
