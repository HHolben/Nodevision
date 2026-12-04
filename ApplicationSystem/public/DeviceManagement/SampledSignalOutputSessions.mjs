// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalOutputSessions.mjs
// This service binds simulated output sessions to the existing registry, principals, and per-channel permissions.

export function createSampledSignalOutputSessions(registry, permissions) {
  const active = new Map(); let disposed = false;
  function open({ principal, runtimeId, channelId, adapter }) {
    if (disposed) throw Error('Output service disposed.');
    const device = registry.get(runtimeId), channel = device?.descriptor.channels.find(item => item.id === channelId);
    if (!device || device.descriptor.origin !== 'simulated' || device.state.availability !== 'available' || device.state.connection !== 'connected' || device.state.operation !== 'ready' ||
      !channel || !['output', 'bidirectional'].includes(channel.direction) || channel.representation.kind !== 'sampled-signal' ||
      !channel.capabilities.some(cap => cap.id === 'generation.sampled-signal' && cap.support === 'adapter') || !device.state.channels.some(item => item.id === channelId && item.availability === 'available') ||
      !device.state.capabilities.some(cap => cap.id === 'generation.sampled-signal' && cap.status === 'available') ||
      !adapter || adapter.providerId !== device.descriptor.identity.providerId || adapter.adapterId !== device.adapterId || !registry.getAdapter(adapter.providerId, adapter.adapterId) || typeof adapter.validate !== 'function' || typeof adapter.configure !== 'function' || typeof adapter.enable !== 'function' || typeof adapter.disable !== 'function') throw Error('Simulated output device or adapter unavailable.');
    const key = `${runtimeId}\0${channelId}`;
    if (active.has(key)) throw Error('Output channel is busy.');
    let state = 'created', config, ticket, timer, reason = '', closed = false;
    const operation = name => ({ target: 'device', runtimeId, channelId, capability: 'generation.sampled-signal', operation: name, accessMode: 'write' });
    function authorize(name, parameters = {}) {
      const grant = permissions.admin.authorize(principal, operation(name), parameters);
      if (grant.status !== 'granted') throw Error(`${name} authorization denied.`);
      return grant;
    }
    function disable(next = 'disabled', why = '') {
      clearInterval(timer); timer = undefined; ticket = undefined;
      try { adapter.disable(); state = next; reason = why; }
      catch (error) { state = 'faulted'; reason = String(error?.message || error); }
    }
    function invalidate() {
      if (closed) return;
      const latest = registry.get(runtimeId), ready = latest && latest.descriptorRevision === device.descriptorRevision && latest.state.availability === 'available' && latest.state.connection === 'connected' && latest.state.operation === 'ready' && latest.state.capabilities.some(item => item.id === 'generation.sampled-signal' && item.status === 'available') && latest.state.channels.some(item => item.id === channelId && item.availability === 'available');
      if (!ready) { disable('disconnected', 'Device became unavailable.'); return; }
      if (!permissions.admin.isPrincipalActive(principal)) { disable('revoked', 'Output authorization ended.'); return; }
      if (ticket && !permissions.admin.isCurrent(ticket)) {
        const replacement = permissions.admin.authorize(principal, operation('enable-output'));
        if (replacement.status === 'granted') ticket = replacement; else disable('revoked', 'Output authorization ended.');
      }
    }
    const deferInvalidation = () => queueMicrotask(() => { if (!closed) invalidate(); });
    const unsubscribeRegistry = registry.subscribe(deferInvalidation), unsubscribePermission = permissions.admin.subscribe(deferInvalidation);
    const handle = Object.freeze({
      get state() { return state; }, get reason() { return reason; }, get configuration() { return config; },
      configure(input) {
        if (closed || state === 'enabled' || ['revoked', 'disconnected', 'faulted'].includes(state)) throw Error('Cannot configure output in this state.');
        const validated = adapter.validate(input, channelId);
        authorize('configuration'); adapter.configure(validated); config = validated; state = 'configured'; reason = ''; return config;
      },
      enable() {
        if (closed || !config || !['configured', 'disabled'].includes(state)) throw Error('Configure output before enabling.');
        ticket = authorize('enable-output');
        try { adapter.enable(); state = 'enabled'; reason = ''; timer = setInterval(invalidate, 100); }
        catch (error) { disable('faulted', String(error?.message || error)); throw error; }
      },
      disable() { if (!closed && !['revoked', 'disconnected', 'faulted'].includes(state)) disable(); },
      dispose() { if (closed) return; closed = true; disable('disposed', 'Consumer disposed.'); unsubscribeRegistry(); unsubscribePermission(); active.delete(key); }
    });
    active.set(key, handle); return handle;
  }
  return Object.freeze({ open, dispose() { if (disposed) return; disposed = true; for (const session of [...active.values()]) session.dispose(); } });
}
