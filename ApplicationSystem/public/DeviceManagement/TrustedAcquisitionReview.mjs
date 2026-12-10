// Nodevision/ApplicationSystem/public/DeviceManagement/TrustedAcquisitionReview.mjs
// This trusted-only module prepares a one-use, per-channel acquisition review using the existing device permission manager.

import { validateAcquisitionConfig } from './SampledSignalContract.mjs';
import { sampledSignalDeviceReady, validateSampledSignalAdapter } from './SampledSignalSessions.mjs';

export function createTrustedAcquisitionReviews({ registry, permissions, acquisitions }) {
  const active = new Set(); let disposed = false;
  function prepare({ principal, runtimeId, configuration, adapter, onUpdate, onSamples } = {}) {
    if (disposed) throw new Error('Acquisition review service disposed');
    if (active.size >= 1024) throw new RangeError('Too many active acquisition reviews');
    const config = validateAcquisitionConfig(configuration), device = registry.get(runtimeId);
    if (!sampledSignalDeviceReady(device, config)) throw new Error('Acquisition device or channel is not ready');
    validateSampledSignalAdapter(adapter, device, registry);
    const revision = device.descriptorRevision;
    const options = { duration: 'once', constraints: { maxRate: config.sampleRate, maxDuration: config.maxFrames / config.sampleRate, modes: [config.mode], access: 'exclusive', readOnly: true } };
    const operations = config.channelIds.map(channelId => ({ target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' }));
    const requests = [], rules = [];
    try { for (const operation of operations) requests.push(permissions.consumer.request(principal, operation, options)); }
    catch (error) { for (const request of requests) permissions.admin.cancelRequest(request); throw error; }
    const first = permissions.admin.inspectRequest(requests[0]);
    const description = Object.freeze({ consumer: first.principalLabel, device: device.descriptor.name || 'Unnamed device', runtimeId,
      channels: Object.freeze([...config.channelIds]), capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read',
      sampleRate: config.sampleRate, encoding: config.encoding, unit: config.unit, mode: config.mode, maxFrames: config.maxFrames,
      durationSeconds: config.maxFrames / config.sampleRate, access: 'exclusive', lifetime: 'once',
      ...(config.timing ? { timing: config.timing } : {}),
      ...(adapter.requestedProcessing ? { processing: Object.freeze({ ...adapter.requestedProcessing }) } : {}),
      ...(adapter.requestedGraph ? { graph: Object.freeze({ ...adapter.requestedGraph }) } : {}) });
    let state = 'pending', session;
    function cancelPending() { for (const request of requests) permissions.admin.cancelRequest(request); }
    function revokeRules() { for (const rule of rules) permissions.admin.revoke(rule); }
    function current() {
      const latest = registry.get(runtimeId);
      return latest?.descriptorRevision === revision && sampledSignalDeviceReady(latest, config) && requests.every(id => permissions.admin.inspectRequest(id)?.status === 'pending');
    }
    function decide(decision) {
      if (state !== 'pending') throw new Error('Acquisition review is not pending');
      if (!['approve', 'deny'].includes(decision)) throw new TypeError('Explicit approval or denial required');
      if (!current()) { state = 'invalidated'; active.delete(handle); cancelPending(); throw new Error('Acquisition review is stale'); }
      if (decision === 'approve') {
        permissions.admin.expire();
        if (!current()) { state = 'invalidated'; active.delete(handle); cancelPending(); throw new Error('Acquisition review is stale'); }
        const existing = permissions.admin.inspect().some(rule => rule.status === 'granted' && !rule.used && rule.principalId === first.principalId && rule.scope.runtimeId === runtimeId && rule.scope.capability === 'acquisition.sampled-signal' && rule.scope.operation === 'acquisition');
        if (existing) { state = 'invalidated'; active.delete(handle); cancelPending(); throw new Error('Existing acquisition grants must be resolved before one-use approval'); }
      }
      state = 'deciding';
      try {
        for (const request of requests) {
          const result = permissions.admin.decide(request, decision === 'approve' ? 'granted' : 'denied');
          if (result.status !== (decision === 'approve' ? 'granted' : 'denied')) throw new Error('Acquisition review could not be decided');
          if (decision === 'approve') rules.push(result.ruleId);
        }
        if (decision === 'deny') { state = 'denied'; active.delete(handle); return null; }
        session = acquisitions.open({ principal, runtimeId, configuration: config, adapter, onUpdate, onSamples });
        state = 'approved'; return session;
      } catch (error) { state = 'failed'; active.delete(handle); cancelPending(); revokeRules(); throw error; }
    }
    function cancel() { if (state !== 'pending') return false; state = 'cancelled'; active.delete(handle); cancelPending(); return true; }
    function revoke() {
      if (state === 'pending') return cancel(); if (state !== 'approved') return false;
      state = 'revoked'; active.delete(handle);
      const terminal = ['completed', 'cancelled', 'faulted', 'disposed'].includes(session?.state);
      const unconsumed = new Set(permissions.admin.inspect().filter(rule => !rule.used).map(rule => rule.id));
      for (const rule of rules) if (!terminal || unconsumed.has(rule)) permissions.admin.revoke(rule);
      session?.dispose(); return true;
    }
    const handle = Object.freeze({ description, get state() { return state; }, decide, cancel, revoke,
      dispose() { if (state === 'pending') cancel(); else if (state === 'approved') revoke(); } });
    active.add(handle); return handle;
  }
  return Object.freeze({ prepare, dispose() { if (disposed) return; disposed = true; for (const review of [...active]) review.dispose(); } });
}
