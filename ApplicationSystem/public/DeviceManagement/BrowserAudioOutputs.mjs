// Application-owned, provider-scoped browser output discovery. No stream or
// output is started by discovery or by platform authorization.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { mediaAuthorizationOperation } from './MediaAuthorization.mjs';

export function createBrowserAudioOutputs(environment = globalThis) {
  const service = createApplicationDeviceService(environment), admin = service.trusted.permissionAdmin;
  const owner = admin.createSession('Audio output discovery'), principal = admin.createPrincipal(owner, 'Audio playback');
  const consumer = service.trusted.createBoundConsumer(principal, 'browser.media');
  admin.decide(consumer.requestDiscovery(), 'granted'); admin.decide(consumer.requestInventory(), 'granted');
  let disposed = false;
  const allowed = () => { const policy = environment.document?.permissionsPolicy || environment.document?.featurePolicy; try { return typeof policy?.allowsFeature !== 'function' || policy.allowsFeature('speaker-selection'); } catch { return false; } };
  return Object.freeze({
    get selectionSupported() { return allowed() && typeof environment.HTMLMediaElement?.prototype?.setSinkId === 'function'; },
    get authorizationSupported() { return allowed() && typeof environment.navigator?.mediaDevices?.selectAudioOutput === 'function'; },
    async refresh() { if (disposed) throw Error('Output discovery is closed.'); return consumer.refresh(); },
    list() {
      if (disposed) return [];
      const visible = service.trusted.observedMediaRuntimeIds();
      return consumer.list().filter(item => item.descriptor.endpoint?.kind === 'audiooutput' && item.state.availability === 'available' && visible.has(item.descriptor.identity.runtimeId) && item.descriptor.endpoint.defaultRole !== 'default').map(item => ({ id: item.descriptor.identity.runtimeId, name: item.descriptor.name || 'Audio output (name unavailable)' }));
    },
    subscribe(listener) { return consumer.subscribe(listener); },
    async authorize(event) {
      if (disposed || !event?.isTrusted) throw Error('Select Authorize device directly.');
      admin.decide(consumer.request(mediaAuthorizationOperation('output')), 'granted');
      const result = await service.trusted.authorizeMedia(principal, 'output');
      if (result.status !== 'platform-granted') throw Error(`Audio output authorization: ${result.status.replaceAll('-', ' ')}.`);
      return result;
    },
    setSink(element, id) { if (disposed) throw Error('Output discovery is closed.'); return service.trusted.setAudioOutput(element, id); },
    dispose() { if (disposed) return; disposed = true; service.dispose(); }
  });
}
