// Nodevision/ApplicationSystem/public/DeviceManagement/TrustedMediaBindings.mjs
// This trusted-only module binds discovered media runtime identities to browser endpoints without exposing raw device IDs to consumers.

import { createMicrophonePcmAdapter } from './MicrophonePcmAdapter.mjs';
import { microphoneAudioConstraints } from './MicrophonePcmGraph.mjs';

export function createTrustedMediaBindings({ registry, reconciler, environment = globalThis }) {
  const media = environment.navigator?.mediaDevices, bindings = new Set();
  let disposed = false, generation = 0, listening = false;
  function invalidateAll() { generation++; for (const binding of [...bindings]) binding.invalidate(); }
  function changed(event) {
    if (event.type === 'registry.disposed' || (event.provider?.id === 'browser.media' && ['provider.failed', 'provider.deregistered'].includes(event.type))) return invalidateAll();
    const device = event.device;
    if (!device) return;
    for (const binding of [...bindings]) if (device.descriptor.identity.runtimeId === binding.runtimeId &&
        (event.type === 'device.deregistered' || event.type === 'device.descriptor-changed' || device.state.availability !== 'available')) binding.invalidate();
  }
  if (typeof registry?.subscribe !== 'function' || typeof reconciler?.localIdentity !== 'function') throw new TypeError('Trusted media registry and discovery owner are required');
  const unsubscribe = registry.subscribe(changed);
  function snapshot(runtimeId) {
    if (disposed) throw new Error('Media binding service disposed');
    const device = registry.get(runtimeId), localId = reconciler.localIdentity(runtimeId);
    if (!device || device.descriptor.identity.providerId !== 'browser.media' || device.adapterId !== 'media-endpoints' || device.descriptor.endpoint?.kind !== 'audioinput' || device.state.availability !== 'available' || !localId) throw new Error('Selected microphone is unavailable');
    let pair;
    try { pair = JSON.parse(localId); } catch { throw new Error('Invalid media endpoint identity'); }
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] !== 'audioinput' || typeof pair[1] !== 'string' || !pair[1] || ['default', 'communications'].includes(pair[1])) throw new Error('A specific browser microphone endpoint is required');
    return { runtimeId, localId, endpointId: pair[1], descriptorRevision: device.descriptorRevision, channelIds: device.descriptor.channels.map(channel => channel.id), label: device.descriptor.name || 'Microphone (label unavailable)' };
  }
  async function verify(expected, epoch) {
    if (environment.isSecureContext === false || typeof media?.enumerateDevices !== 'function' || typeof media?.addEventListener !== 'function' || !('ondevicechange' in media)) throw new Error('Trusted microphone discovery is unavailable');
    const current = snapshot(expected.runtimeId);
    if (generation !== epoch || current.localId !== expected.localId || current.descriptorRevision !== expected.descriptorRevision) throw new Error('Microphone selection is stale');
    const entries = await media.enumerateDevices();
    const after = snapshot(expected.runtimeId);
    if (generation !== epoch || after.localId !== expected.localId || after.descriptorRevision !== expected.descriptorRevision || !Array.isArray(entries) || entries.filter(item => item?.kind === 'audioinput' && item.deviceId === expected.endpointId).length !== 1) throw new Error('Microphone selection is stale or unavailable');
  }
  async function bind(runtimeId) {
    if (typeof runtimeId !== 'string' || !runtimeId) throw new TypeError('Selected runtime identity is required');
    if (!listening && typeof media?.addEventListener === 'function') { media.addEventListener('devicechange', invalidateAll); listening = true; }
    const expected = snapshot(runtimeId), epoch = generation;
    await verify(expected, epoch);
    const listeners = new Set(); let valid = true;
    const internal = { runtimeId, invalidate() { if (!valid) return; valid = false; bindings.delete(internal); for (const listener of [...listeners]) { try { listener(); } catch { /* Cleanup proceeds for other sessions. */ } } listeners.clear(); } };
    bindings.add(internal);
    const assertValid = () => { if (!valid || disposed || generation !== epoch) throw new Error('Microphone selection is stale'); };
    async function revalidate() { try { assertValid(); await verify(expected, epoch); assertValid(); } catch (error) { internal.invalidate(); throw error; } }
    return Object.freeze({
      get valid() { return valid && !disposed; },
      selection: Object.freeze({ runtimeId, label: expected.label, channelIds: Object.freeze([...expected.channelIds]) }),
      subscribeInvalidation(listener) {
        if (typeof listener !== 'function') throw new TypeError('Invalidation listener required');
        assertValid(); listeners.add(listener); return () => listeners.delete(listener);
      },
      // Called only from the isolated, user-initiated microphone authorization.
      // This inspects the selected endpoint's actual mono request response; it
      // never creates an audio graph or reads samples.
      async probeMonoChannels() {
        await revalidate();
        if (typeof media?.getUserMedia !== 'function') throw Error('Microphone channel detection is unavailable');
        const audioProcessing = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        async function probe(channelCount) {
          let stream, result, failure;
          try {
            const audio = microphoneAudioConstraints({ deviceId: expected.endpointId, channelCount, audioProcessing });
            stream = await media.getUserMedia({ audio, video: false });
            const all = stream?.getTracks?.(), audioTracks = stream?.getAudioTracks?.();
            if (!Array.isArray(all) || !Array.isArray(audioTracks) || all.length !== 1 || audioTracks.length !== 1 || all[0] !== audioTracks[0] || audioTracks[0].readyState !== 'live') throw Error('Cannot verify the selected microphone');
            const settings = audioTracks[0].getSettings?.() || {};
            if (settings.deviceId !== expected.endpointId || ![1, 2].includes(settings.channelCount)) throw Error('Cannot verify the selected microphone and its channel count');
            for (const [key, requested] of Object.entries(audioProcessing)) {
              if (settings[key] !== undefined && settings[key] !== requested) throw Error(`Microphone processing setting ${key} differs from the recording configuration`);
            }
            result = settings.channelCount;
            await revalidate();
          } catch (error) { failure = error; }
          finally {
            if (stream) {
              let tracks;
              try { tracks = stream.getTracks(); if (!Array.isArray(tracks) || !tracks.length) throw Error(); }
              catch { failure = Error('Microphone channel check cleanup failed'); }
              for (const track of tracks || []) { try { track.stop(); if (track.readyState !== 'ended') throw Error(); } catch { failure = Error('Microphone channel check cleanup failed'); } }
            }
          }
          if (failure) throw failure;
          assertValid();
          return result;
        }
        let mono;
        try { mono = await probe(1); }
        catch (error) { if (error?.name !== 'OverconstrainedError') throw error; }
        if (mono === 1) return 1;
        // Verify stereo using the actual stereo constraints, rather than
        // trusting a browser that ignored an exact mono channel request.
        if (await probe(2) !== 2) throw Error('Cannot verify a compatible microphone channel configuration');
        return 2;
      },
      createAdapter({ channelIds, processing, graphMode } = {}) {
        assertValid();
        if (!Array.isArray(channelIds) || !channelIds.length || channelIds.some(id => !expected.channelIds.includes(id))) throw new Error('Microphone channels do not belong to the selected device');
        const adapter = createMicrophonePcmAdapter({ providerId: 'browser.media', adapterId: 'media-endpoints', runtimeId, deviceId: expected.endpointId, channelIds, processing, graphMode, environment });
        return Object.freeze({
          providerId: adapter.providerId, adapterId: adapter.adapterId,
          get requestedProcessing() { return adapter.requestedProcessing; },
          get requestedGraph() { return adapter.requestedGraph; },
          get status() {
            const { mediaSettings, ...status } = adapter.status;
            if (!mediaSettings) return Object.freeze(status);
            const { deviceId, groupId, ...settings } = mediaSettings;
            return Object.freeze({ ...status, mediaSettings: Object.freeze(settings) });
          },
          validate(config, device) { assertValid(); if (device.descriptorRevision !== expected.descriptorRevision) throw new Error('Microphone selection is stale'); adapter.validate(config, device); },
          async start(args) {
            let stopped = false;
            const lost = () => { if (!stopped) args.onError(Object.assign(new Error('Microphone selection became unavailable'), { discardSamples: true })); };
            const detach = () => { stopped = true; listeners.delete(lost); args.signal.removeEventListener('abort', detach); };
            listeners.add(lost);
            args.signal.addEventListener('abort', detach, { once: true });
            try {
              await revalidate();
              if (args.signal.aborted) throw new Error('Microphone acquisition cancelled');
              const opened = await adapter.start({ ...args, onBatch(batch) { if (valid && !args.signal.aborted && !stopped) args.onBatch(batch); } });
              if (!valid || args.signal.aborted) { detach(); await opened.stop(); throw new Error('Microphone selection became unavailable'); }
              return { stop() { detach(); return opened.stop(); } };
            } catch (error) { detach(); throw error; }
          }
        });
      },
      dispose: internal.invalidate
    });
  }
  return Object.freeze({ bind, dispose() { if (disposed) return; disposed = true; invalidateAll(); unsubscribe(); media?.removeEventListener?.('devicechange', invalidateAll); } });
}
