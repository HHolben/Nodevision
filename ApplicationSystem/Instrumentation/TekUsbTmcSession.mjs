// Nodevision/ApplicationSystem/Instrumentation/TekUsbTmcSession.mjs
// Trusted-only session binds DMS authorization to a selected USBTMC endpoint and query-only Tek operations.

import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';

import { isTekReadOnlyQuery } from './TekReadOnlyQueries.mjs';

async function openTekUsbTmcSession({ registry, permissionAdmin, principal, runtimeId, channelId, discovery, endpointId, openEndpoint, identityCurrent, signal, openTimeoutMs = 5000 } = {}) {
  const device = registry?.get(runtimeId), channel = device?.descriptor?.channels?.find(item => item.id === channelId);
  if (!device || device.descriptor.origin !== 'physical' || device.state.availability !== 'available' || device.state.connection !== 'connected' || !channel || !channel.capabilities.some(item => item.id === 'acquisition.sampled-signal') ||
      typeof permissionAdmin?.authorizeMany !== 'function' || typeof permissionAdmin?.isCurrent !== 'function' || typeof permissionAdmin?.subscribe !== 'function' || typeof discovery?.resolve !== 'function' || typeof openEndpoint !== 'function' || typeof identityCurrent !== 'function' || !Number.isSafeInteger(openTimeoutMs) || openTimeoutMs < 1 || openTimeoutMs > 60000) throw Error('Physical DMS target or trusted backend unavailable.');
  const operation = (name, accessMode) => ({ target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: name, accessMode });
  const approval = permissionAdmin.authorizeMany(principal, [operation('command', 'execute'), operation('inspection', 'read'), operation('acquisition', 'read')]);
  if (approval.status !== 'granted') throw Error('Connection, inspection and acquisition authorization required.');
  const valid = () => approval.grants.every(permissionAdmin.isCurrent) && identityCurrent();
  if (!valid() || signal?.aborted) throw Error('USBTMC authorization unavailable.');
  const endpoint = await discovery.resolve(endpointId);
  if (!valid() || signal?.aborted || endpoint.vendor !== '0699' || endpoint.product !== '039b' || !/^\/dev\/usbtmc(?:0|[1-9][0-9]{0,5})$/.test(endpoint.node)) throw Error('USBTMC candidate identity or authorization changed.');
  let handle, transport, cleanupStatus = 'not-opened', disposed = false, identified = false;
  const abort = new AbortController(), cancel = () => abort.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const unwatch = permissionAdmin.subscribe(() => { if (!valid()) abort.abort(); });
  const unsubscribeRegistry = registry.subscribe(() => {
    const latest = registry.get(runtimeId);
    if (!latest || latest.descriptorRevision !== device.descriptorRevision || latest.state.availability !== 'available' || latest.state.connection !== 'connected') abort.abort();
  });
  let closePromise;
  async function close() {
    if (closePromise) return closePromise;
    disposed = true; abort.abort(); unwatch(); unsubscribeRegistry(); signal?.removeEventListener('abort', cancel);
    closePromise = (async () => {
      if (!handle) return;
      cleanupStatus = 'pending';
      let timer;
      try {
        await Promise.race([Promise.resolve().then(() => handle.close()), new Promise((resolve, reject) => { timer = setTimeout(() => reject(Error('Cleanup timed out.')), 1000); })]);
        cleanupStatus = 'closed';
      } catch { cleanupStatus = 'unknown'; throw Object.assign(new Error('USBTMC cleanup could not be confirmed.'), { cleanupFailed: true }); }
      finally { clearTimeout(timer); }
    })();
    return closePromise;
  }
  abort.signal.addEventListener('abort', () => { if (handle) { cleanupStatus = 'pending'; queueMicrotask(() => close().catch(() => {})); } }, { once: true });
  try {
    let opening = true, openTimer, onAbort;
    const pendingOpen = Promise.resolve().then(() => openEndpoint(endpoint, { signal: abort.signal }));
    pendingOpen.then(late => { if (!opening && late?.close) Promise.resolve().then(() => late.close()).catch(() => {}); }, () => {});
    try {
      const cancelled = new Promise((resolve, reject) => { onAbort = () => reject(Object.assign(new Error('USBTMC connection cancelled or timed out; cleanup is unconfirmed.'), { cleanupFailed: true })); abort.signal.addEventListener('abort', onAbort, { once: true }); });
      openTimer = setTimeout(() => abort.abort(), openTimeoutMs);
      handle = await Promise.race([pendingOpen, cancelled]);
    } finally { opening = false; clearTimeout(openTimer); abort.signal.removeEventListener('abort', onAbort); }
    if (!handle || !['read', 'write', 'close'].every(key => typeof handle[key] === 'function')) throw Error('Invalid USBTMC backend handle.');
    if (handle.terminated !== undefined) {
      if (typeof handle.terminated?.then !== 'function') throw Error('Invalid USBTMC worker termination notification.');
      Promise.resolve(handle.terminated).then(cancel, cancel);
    }
    if (abort.signal.aborted || !valid()) throw Error('USBTMC connection cancelled or revoked.');
    const checked = await discovery.resolve(endpointId);
    if (checked !== endpoint || abort.signal.aborted || !valid()) throw Error('USBTMC endpoint changed while connecting.');
    const exchange = createFramedInstrumentExchange({ write: handle.write.bind(handle), read: handle.read.bind(handle), close });
    transport = createInstrumentTransport(exchange);
    return Object.freeze({
      get state() { return disposed ? 'closed' : transport.state; }, get cleanupStatus() { return cleanupStatus; },
      get authorizationCurrent() { const latest = registry.get(runtimeId); return valid() && latest?.descriptorRevision === device.descriptorRevision && latest.state.availability === 'available' && latest.state.connection === 'connected'; },
      async request(command, options = {}) {
        if (!isTekReadOnlyQuery(command)) throw Error('Only documented read-only Tek queries are allowed.');
        if (!identified && command !== '*IDN?') throw Error('Instrument identity must be verified first.');
        if (abort.signal.aborted || !valid()) { await close(); throw Error('USBTMC authorization ended.'); }
        try { if (await discovery.resolve(endpointId) !== endpoint) throw Error('USBTMC endpoint changed.'); }
        catch (error) { await close(); throw error; }
        if (abort.signal.aborted || !valid()) { await close(); throw Error('USBTMC authorization ended.'); }
        const requestAbort = new AbortController(), onCancel = () => requestAbort.abort();
        abort.signal.addEventListener('abort', onCancel, { once: true });
        options.signal?.addEventListener('abort', onCancel, { once: true });
        if (abort.signal.aborted || options.signal?.aborted) requestAbort.abort();
        try {
          const response = await transport.request(command, { ...options, signal: requestAbort.signal });
          if (abort.signal.aborted || !valid()) { await close(); throw Error('USBTMC authorization ended.'); }
          if (command === '*IDN?') {
            const parts = new TextDecoder().decode(response).trim().replace(/^:/, '').split(',').map(part => part.trim());
            if (parts.length < 4 || parts[0].toUpperCase() !== 'TEKTRONIX' || parts[1].toUpperCase() !== 'DPO2004B' || parts[2] !== endpoint.serial) { await close(); throw Error('Instrument identity does not match the registered endpoint.'); }
            identified = true;
          }
          return response;
        } finally { abort.signal.removeEventListener('abort', onCancel); options.signal?.removeEventListener('abort', onCancel); }
      },
      dispose: close
    });
  } catch (error) { await close(); throw error; }
}


export function createTekUsbTmcService({ registry, permissionAdmin, discovery, openEndpoint, resolveRegisteredIdentity }) {
  if (!registry || !permissionAdmin || !discovery || typeof openEndpoint !== 'function' || typeof resolveRegisteredIdentity !== 'function') throw TypeError('Trusted USBTMC service dependencies required.');
  const bindings = new WeakMap(), sessions = new Set(), owners = new WeakMap(), uncertain = new Set(), openingDevices = new Set(); let disposed = false, opening = 0, disposal;
  return Object.freeze({
    async bind({ runtimeId, channelId, endpointId }) {
      if (disposed) throw Error('USBTMC service disposed.');
      const device = registry.get(runtimeId), channel = device?.descriptor?.channels?.find(item => item.id === channelId);
      if (!device || device.descriptor.origin !== 'physical' || !channel || !channel.capabilities.some(item => item.id === 'acquisition.sampled-signal')) throw Error('Physical channel is not registered.');
      const endpoint = await discovery.resolve(endpointId), registeredIdentity = resolveRegisteredIdentity(runtimeId);
      if (disposed || endpoint.vendor !== '0699' || endpoint.product !== '039b' || !endpoint.serial || endpoint.serial !== registeredIdentity?.serial || device.descriptor.manufacturer?.toUpperCase() !== 'TEKTRONIX' || device.descriptor.model?.toUpperCase() !== 'DPO2004B') throw Error('Selected endpoint does not match the registered Tek identity.');
      const token = Object.freeze({}); bindings.set(token, { runtimeId, channelId, endpointId, endpoint, revision: device.descriptorRevision }); return token;
    },
    async open({ binding, principal, signal, openTimeoutMs, expectedRuntimeId, expectedChannelId }) {
      const record = bindings.get(binding);
      if (disposed || !record) throw Error('USBTMC endpoint binding unavailable.');
      if ((expectedRuntimeId !== undefined || expectedChannelId !== undefined) && (record.runtimeId !== expectedRuntimeId || record.channelId !== expectedChannelId)) throw Error('USBTMC binding differs from the reviewed device or channel.');
      if (uncertain.has(record.runtimeId) || [...sessions].some(session => owners.get(session) === record.runtimeId && session.cleanupStatus === 'unknown')) { uncertain.add(record.runtimeId); throw Error('USBTMC cleanup is unconfirmed; close the instrumentation service.'); }
      if ([...sessions].some(session => owners.get(session) === record.runtimeId && session.cleanupStatus === 'pending')) throw Error('USBTMC cleanup is still pending.');
      if (openingDevices.has(record.runtimeId) || [...sessions].some(session => owners.get(session) === record.runtimeId && session.state !== 'closed')) throw Error('USBTMC endpoint already has an owned session.');
      opening++; openingDevices.add(record.runtimeId);
      try {
        const device = registry.get(record.runtimeId), endpoint = await discovery.resolve(record.endpointId);
        if (disposed || device?.descriptorRevision !== record.revision || endpoint !== record.endpoint || resolveRegisteredIdentity(record.runtimeId)?.serial !== endpoint.serial) throw Error('USBTMC endpoint binding is stale.');
        const session = await openTekUsbTmcSession({ registry, permissionAdmin, discovery, openEndpoint, identityCurrent: () => resolveRegisteredIdentity(record.runtimeId)?.serial === record.endpoint.serial, principal, signal, openTimeoutMs, runtimeId: record.runtimeId, channelId: record.channelId, endpointId: record.endpointId });
        if (disposed) { await session.dispose(); throw Error('USBTMC service disposed during connection.'); }
        const wrapped = Object.freeze({ get state() { return session.state; }, get cleanupStatus() { return session.cleanupStatus; }, get authorizationCurrent() { return !disposed && session.authorizationCurrent; }, request: session.request,
          async dispose() { try { await session.dispose(); } catch (error) { uncertain.add(record.runtimeId); throw error; } finally { sessions.delete(wrapped); } } });
        owners.set(wrapped, record.runtimeId); sessions.add(wrapped); return wrapped;
      } catch (error) { if (error?.cleanupFailed === true) uncertain.add(record.runtimeId); throw error;
      } finally { opening--; openingDevices.delete(record.runtimeId); }
    },
    dispose() {
      if (disposal) return disposal; disposed = true;
      const pendingOpen = opening > 0;
      disposal = (async () => { const results = await Promise.allSettled([...sessions].map(session => session.dispose())); sessions.clear();
        return Object.freeze({ cleanup: pendingOpen || uncertain.size > 0 || results.some(item => item.status === 'rejected') ? 'unknown' : 'confirmed' }); })();
      return disposal;
    }
  });
}
