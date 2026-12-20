// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAuthorization.mjs
// This module coordinates isolated discovery enrollment and explicit microphone selection.

import { mediaAuthorizationOperation } from '../../public/DeviceManagement/MediaAuthorization.mjs';
import { createBrowserMicrophoneProvider } from '../../public/DeviceManagement/BrowserMicrophoneProvider.mjs';

// This module relies on its caller running only fixed application code in the
// isolated top-level origin. A trusted event is not a boundary in a shared realm.
export function createMicrophoneAuthorization({ service, owner, onChange = () => {}, createProvider = createBrowserMicrophoneProvider }) {
  const admin = service?.trusted?.permissionAdmin;
  if (!admin || !owner || typeof onChange !== 'function' || typeof createProvider !== 'function') throw TypeError('A trusted device service and owner are required.');
  let principal = admin.createPrincipal(owner, 'Browser microphone recorder');
  let state = 'discovery-required', selected, provider, unsubscribe, grant, generation = 0, disposed = false;
  const report = (next, reason = '') => { state = next; onChange({ state, reason, selected }); };
  const gesture = event => { if (disposed || event?.isTrusted !== true) throw Error('A direct user action in the isolated microphone window is required.'); };
  function clearSelection() { unsubscribe?.(); unsubscribe = undefined; provider?.dispose(); provider = undefined; selected = undefined; }
  return Object.freeze({
    get state() { return state; }, get selected() { return selected; }, get provider() { return provider; },
    async authorizeDiscovery(event) {
      gesture(event);
      if (state === 'waiting-permission') throw Error('Browser permission is already pending.');
      const token = ++generation; clearSelection();
      admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Browser microphone recorder');
      const request = service.consumer.permissions.request(principal, mediaAuthorizationOperation('audio'), { duration: 'once' });
      grant = admin.decide(request, 'granted').ruleId;
      report('waiting-permission');
      let result;
      try { result = await service.trusted.authorizeMedia(principal, 'audio'); }
      catch (error) { if (!disposed && generation === token) { admin.revoke(grant); grant = undefined; report('discovery-required', String(error?.message || error)); } throw error; }
      if (disposed || generation !== token) {
        if (!disposed && result?.status === 'cleanup-failed') report(state, 'A temporary microphone track could not be stopped.');
        return { status: 'invalidated' };
      }
      grant = undefined;
      report(result.status === 'platform-granted' ? 'selection-required' : 'discovery-required', result.status);
      return result;
    },
    async select(event, runtimeId, channels) {
      gesture(event);
      if (!['selection-required', 'authorized'].includes(state)) throw Error('Authorize browser microphone discovery first.');
      if (typeof runtimeId !== 'string' || !runtimeId || ![1, 2, 'auto-mono'].includes(channels)) throw TypeError('Select a specific microphone and channel count.');
      const token = ++generation; clearSelection(); report('selecting');
      try {
        let acquisitionChannels = channels;
        if (channels === 'auto-mono') {
          const binding = await service.trusted.bindMicrophone(runtimeId);
          try {
            if (disposed || generation !== token) throw Error('Microphone selection was cancelled.');
            acquisitionChannels = await binding.probeMonoChannels();
          } finally { binding.dispose(); }
          if (disposed || generation !== token) throw Error('Microphone selection was cancelled.');
        }
        const next = await createProvider({ service, principal, runtimeId, channels: acquisitionChannels });
        if (disposed || generation !== token) { next.dispose(); throw Error('Microphone selection was cancelled.'); }
        provider = next; selected = Object.freeze({ runtimeId, channels: acquisitionChannels });
        unsubscribe = next.subscribeInvalidation?.(() => {
          if (!disposed && generation === token && provider === next) { generation++; clearSelection(); admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Browser microphone recorder'); report('discovery-required', 'The selected microphone changed or disconnected.'); }
        });
        report('authorized'); return selected;
      } catch (error) { if (!disposed && generation === token) { clearSelection(); report('selection-required', String(error?.message || error)); } throw error; }
    },
    resetSelection() { if (!disposed && state === 'authorized') { generation++; clearSelection(); report('selection-required'); } },
    invalidate() { if (disposed) return; generation++; if (grant) { admin.revoke(grant); grant = undefined; } clearSelection(); admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Browser microphone recorder'); report('discovery-required'); },
    cancel(event) {
      gesture(event); generation++; if (grant) { admin.revoke(grant); grant = undefined; }
      clearSelection(); admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Browser microphone recorder'); report('discovery-required');
    },
    dispose() {
      if (disposed) return; disposed = true; generation++; if (grant) admin.revoke(grant);
      clearSelection(); admin.disposePrincipal(principal); state = 'disposed';
    }
  });
}
