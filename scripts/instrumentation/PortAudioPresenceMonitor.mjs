// Poll only an explicitly selected engineering endpoint; failure to verify invalidates its authority.
export function createPortAudioPresenceMonitor({ enrollment, enumerate, verifyBusyInput = async () => false, intervalMs = 2000, timeoutMs = 5000, onObservation = () => {} } = {}) {
  if (!enrollment || typeof enrollment.reconcile !== 'function' || typeof enrollment.invalidate !== 'function' || typeof enumerate !== 'function' ||
      !Number.isSafeInteger(intervalMs) || intervalMs < 100 || intervalMs > 60000 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60000) throw TypeError('Invalid endpoint monitor');
  let disposed = false, running = false, generation = 0, timer, pending;
  async function check() {
    if (disposed) throw Error('Endpoint monitor disposed');
    if (pending) return pending;
    const ticket = generation;
    pending = (async () => {
      let timeout;
      try {
        const listing = await Promise.race([Promise.resolve().then(enumerate), new Promise((_, reject) => { timeout = setTimeout(() => reject(Object.assign(Error('Endpoint refresh timed out'), { code: 'DISCOVERY_TIMEOUT' })), timeoutMs); })]);
        if (disposed || ticket !== generation) throw Error('Endpoint refresh cancelled');
        let observation;
        if (listing && Array.isArray(listing.devices)) {
          const item = listing.devices.find(value => value?.index === enrollment.selectedIndex);
          const fields = ['index', 'name', 'host_api', 'max_input_channels', 'max_output_channels', 'default_sample_rate', 'availability', 'connection'];
          const endpoint = item ? Object.fromEntries(fields.filter(key => ['string', 'number'].includes(typeof item[key])).map(key => [key, typeof item[key] === 'string' ? item[key].slice(0, 256) : item[key]])) : null;
          observation = { endpoint, indices: listing.devices.slice(0, 64).map(value => Number.isSafeInteger(value?.index) ? value.index : null), total: listing.devices.length };
        }
        const candidate = Array.isArray(listing?.devices) ? listing.devices.find(value => value?.index === enrollment.selectedIndex) : undefined;
        const verifiedBusyInput = candidate?.max_input_channels === 0 && await Promise.race([
          Promise.resolve().then(() => verifyBusyInput(candidate)),
          new Promise((_, reject) => { clearTimeout(timeout); timeout = setTimeout(() => reject(Object.assign(Error('Busy input verification timed out'), { code: 'DISCOVERY_TIMEOUT' })), timeoutMs); })
        ]) === true;
        if (observation) { try { onObservation({ ...observation, ...(candidate?.max_input_channels === 0 ? { busyInputVerified: verifiedBusyInput } : {}) }); } catch { /* Diagnostics cannot alter verification. */ } }
        if (disposed || ticket !== generation) throw Error('Endpoint refresh cancelled');
        if (!enrollment.reconcile(listing, { verifiedBusyInput })) throw Error('Selected endpoint changed or disappeared');
        return true;
      } catch (error) {
        if (!disposed && ticket === generation) {
          const message = String(error?.message || error).slice(0, 400);
          const category = error?.code === 'DISCOVERY_TIMEOUT' || error?.code === 'ETIMEDOUT' || error?.killed ? 'DISCOVERY_TIMEOUT' : message.startsWith('MALFORMED_DISCOVERY:') ? 'MALFORMED_DISCOVERY' : 'DISCOVERY_PROCESS_FAILED';
          enrollment.invalidate(`${category}: ${message}`);
        }
        throw error;
      } finally { clearTimeout(timeout); }
    })();
    try { return await pending; } finally { pending = null; }
  }
  function schedule() {
    if (!running || disposed) return;
    timer = setTimeout(async () => { try { await check(); } catch { running = false; } schedule(); }, intervalMs);
  }
  return Object.freeze({
    check,
    start() { if (disposed) throw Error('Endpoint monitor disposed'); if (!running) { running = true; schedule(); } },
    stop() { running = false; clearTimeout(timer); timer = null; },
    dispose() { if (disposed) return; disposed = true; running = false; generation++; clearTimeout(timer); }
  });
}
