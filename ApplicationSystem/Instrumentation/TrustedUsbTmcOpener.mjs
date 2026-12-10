// Nodevision/ApplicationSystem/Instrumentation/TrustedUsbTmcOpener.mjs
// Resolve an approved USBTMC selection to a checked injected descriptor and query-only backend.
const reservedDevices = new Set();

export function createTrustedUsbTmcOpener({ discovery, endpointId, authorize, openDescriptor, statDescriptor, createBackend }) {
  if (typeof discovery?.resolve !== 'function' || typeof endpointId !== 'string' || typeof authorize !== 'function' || typeof openDescriptor !== 'function' || typeof statDescriptor !== 'function' || typeof createBackend !== 'function') throw TypeError('Trusted USBTMC opener dependencies are required.');
  const check = signal => { if (signal?.aborted || authorize() !== true) throw Error('USBTMC open authorization ended.'); };
  return async (selected, { signal } = {}) => {
    check(signal);
    const expected = await discovery.resolve(endpointId); check(signal);
    if (selected !== expected || expected.driver !== 'usbtmc' || !/^[0-9a-f]{2}$/i.test(expected.interfaceNumber || '') || !/^\/dev\/usbtmc(?:0|[1-9][0-9]{0,5})$/.test(expected.node) || !Number.isSafeInteger(expected.deviceNumber) || expected.deviceNumber < 0) throw Error('USBTMC endpoint or driver identity is not verified.');
    const reservation = expected.deviceNumber;
    if (reservedDevices.has(reservation)) throw Error('USBTMC endpoint already has an owned session.');
    reservedDevices.add(reservation); let descriptor, backend;
    try {
      descriptor = await openDescriptor(expected.node, { noFollow: true, closeOnExec: true, signal }); check(signal);
      if (descriptor && Number.isSafeInteger(descriptor.fd) && descriptor.fd >= 0 && typeof descriptor.close !== 'function') throw Object.assign(new Error('Opened USBTMC descriptor has no confirmed cleanup.'), { cleanupFailed: true });
      if (!descriptor || !Number.isSafeInteger(descriptor.fd) || descriptor.fd < 3 || typeof descriptor.close !== 'function') throw Error('Invalid opened descriptor.');
      const stat = await statDescriptor(descriptor); check(signal);
      if (!stat?.isCharacterDevice?.() || stat.dev !== expected.nodeDevice || stat.ino !== expected.nodeInode || stat.rdev !== expected.deviceNumber) throw Error('Opened USBTMC descriptor differs from discovery.');
      if (await discovery.resolve(endpointId) !== expected) throw Error('USBTMC endpoint changed during open.');
      check(signal); backend = await createBackend({ fd: descriptor.fd });
      if (backend && typeof backend.close !== 'function') throw Object.assign(new Error('USBTMC backend has no confirmed cleanup.'), { cleanupFailed: true });
      if (!backend || !['read', 'write', 'close'].every(key => typeof backend[key] === 'function')) throw Error('Invalid USBTMC descriptor backend.');
      if (backend.terminated !== undefined && typeof backend.terminated?.then !== 'function') throw Error('Invalid USBTMC worker termination notification.');
      if (backend.ready !== undefined) {
        if (typeof backend.ready?.then !== 'function') throw Error('Invalid USBTMC worker readiness.');
        let cancel; const aborted = new Promise((_, reject) => { cancel = () => reject(Error('USBTMC open authorization ended.')); signal?.addEventListener('abort', cancel, { once: true }); });
        try { check(signal); await Promise.race([backend.ready, aborted]); } finally { signal?.removeEventListener('abort', cancel); }
      }
      await descriptor.close(); descriptor = null; check(signal);
      let closing;
      return Object.freeze({ read: backend.read.bind(backend), write: backend.write.bind(backend), terminated: backend.terminated,
        close() { if (!closing) closing = Promise.resolve().then(() => backend.close()).then(() => { reservedDevices.delete(reservation); }); return closing; } });
    } catch (error) {
      const cleanup = await Promise.allSettled([...(backend?.close ? [Promise.resolve().then(() => backend.close())] : []), ...(descriptor?.close ? [Promise.resolve().then(() => descriptor.close())] : [])]);
      if (error?.cleanupFailed !== true && cleanup.every(result => result.status === 'fulfilled')) reservedDevices.delete(reservation);
      else throw Object.assign(new AggregateError([error, ...cleanup.filter(result => result.status === 'rejected').map(result => result.reason)], 'USBTMC open failed and cleanup is unconfirmed.'), { cleanupFailed: true });
      throw error;
    }
  };
}
