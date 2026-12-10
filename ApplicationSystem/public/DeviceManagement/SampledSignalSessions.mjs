// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalSessions.mjs
// This module binds sampled-signal sessions to registered devices and scoped permission grants inside the trusted device service.

import { validateAcquisitionConfig } from './SampledSignalContract.mjs';
import { createSampledSignalSession } from './SampledSignalSession.mjs';

export function sampledSignalDeviceReady(device, config) {
  if (!device || device.state.availability !== 'available' || device.state.connection !== 'connected' || device.state.operation !== 'ready' ||
      device.state.resource?.status === 'owned' || device.state.resource?.status === 'reserved') return false;
  if (!device.state.capabilities.some(item => item.id === 'acquisition.sampled-signal' && item.status === 'available')) return false;
  return config.channelIds.every(id => {
    const channel = device.descriptor.channels.find(item => item.id === id);
    return channel && ['input', 'bidirectional'].includes(channel.direction) && channel.representation.kind === 'sampled-signal' &&
      (!channel.unit || channel.unit === config.unit) &&
      channel.capabilities.some(cap => cap.id === 'acquisition.sampled-signal' && cap.support === 'adapter') &&
      device.state.channels.some(item => item.id === id && item.availability === 'available');
  });
}

export function validateSampledSignalAdapter(adapter, device, registry) {
  if (!adapter || typeof adapter.validate !== 'function' || typeof adapter.start !== 'function' || adapter.providerId !== device.descriptor.identity.providerId || adapter.adapterId !== device.adapterId || !registry.getAdapter(adapter.providerId, adapter.adapterId)) throw new TypeError('Invalid or mismatched acquisition adapter');
}

export function createSampledSignalSessions(registry, permissions) {
  const active = new Map(); let disposed = false;
  function open({ principal, runtimeId, configuration, adapter, onUpdate, onSamples } = {}) {
    if (disposed) throw new Error('Acquisition service disposed');
    const config = validateAcquisitionConfig(configuration), device = registry.get(runtimeId);
    if (!sampledSignalDeviceReady(device, config)) throw new Error('Device or sampled-signal channel is not ready');
    if (active.has(runtimeId)) throw new Error('Device acquisition is busy');
    if ((onUpdate !== undefined && typeof onUpdate !== 'function') || (onSamples !== undefined && typeof onSamples !== 'function')) throw new TypeError('Invalid acquisition consumer callback');
    validateSampledSignalAdapter(adapter, device, registry);
    const operations = config.channelIds.map(channelId => ({ target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' }));
    const params = { rate: config.sampleRate, duration: config.maxFrames / config.sampleRate, mode: config.mode, access: 'exclusive' };
    if (operations.some(op => permissions.consumer.evaluate(principal, op, params).status !== 'granted')) throw new Error('Acquisition authorization denied');
    adapter.validate(config, device);
    const authorize = () => {
      if (!sampledSignalDeviceReady(registry.get(runtimeId), config)) return [];
      const grant = permissions.admin.authorizeMany(principal, operations, params);
      return grant.status === 'granted' ? grant.grants : [];
    };
    const watch = invalidate => {
      const a = registry.subscribe(event => {
        if ((event.device?.descriptor.identity.runtimeId === runtimeId && !sampledSignalDeviceReady(event.device, config)) || event.type === 'registry.disposed') invalidate('RUNTIME_UNAVAILABLE: Device or sampled-signal channel became unavailable');
      });
      const b = permissions.admin.subscribe(event => {
        if (['permission.revoked', 'permission.invalidated', 'permission.expired', 'principal.disposed', 'permission.denied'].includes(event.type)) {
          const category = sampledSignalDeviceReady(registry.get(runtimeId), config) ? 'AUTHORIZATION_INVALIDATION' : 'RUNTIME_UNAVAILABLE';
          invalidate(`${category}: ${event.type}`);
        }
      });
      return () => { a(); b(); };
    };
    const session = createSampledSignalSession({ config, adapter, authorize, current: permissions.admin.isCurrent, watch, onUpdate, onSamples, release: () => active.delete(runtimeId) });
    active.set(runtimeId, session);
    return session;
  }
  return Object.freeze({ open, dispose() { if (disposed) return; disposed = true; for (const session of active.values()) session.dispose(); } });
}
