// Nodevision/ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs
// This module owns the application device registry and coordinates restricted passive discovery and provider cleanup.

import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createDiscoveryCoordinator } from './DiscoveryCoordinator.mjs';
import { createDiscoveryReconciler } from './DiscoveryReconcile.mjs';
import { createMediaDiscovery } from './MediaDiscovery.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { createMediaAuthorization } from './MediaAuthorization.mjs';
import { runProtectedOperation } from './ProtectedOperation.mjs';
import { createScopedDeviceConsumer } from './ScopedDeviceConsumer.mjs';
import { createSampledSignalSessions } from './SampledSignalSessions.mjs';
import { createTrustedMediaBindings } from './TrustedMediaBindings.mjs';
import { createTrustedAcquisitionReviews } from './TrustedAcquisitionReview.mjs';
import { createSampledSignalOutputSessions } from './SampledSignalOutputSessions.mjs';

export function createApplicationDeviceService(environment = globalThis) {
  const registry = createDeviceRegistry();
  const discovery = createDiscoveryCoordinator();
  const permissions = createPermissionManager(registry.reader);
  const acquisitions = createSampledSignalSessions(registry.reader, permissions);
  const outputs = createSampledSignalOutputSessions(registry.reader, permissions);
  const reviews = createTrustedAcquisitionReviews({ registry: registry.reader, permissions, acquisitions });
  const media = createMediaDiscovery(environment);
  const handle = registry.admin.registerProvider({ id: 'browser.media', name: media.info.name, interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  handle.registerAdapter({ id: 'media-endpoints', name: 'Browser media enumeration', interfaceVersion: '1.0' });
  let disposed = false, requested = false, pending = false;
  let unlisten = () => {};
  const disposeMedia = media.dispose.bind(media);
  media.dispose = () => { unlisten(); disposeMedia(); handle.deregister(); };
  const reconciler = createDiscoveryReconciler(handle, 'media-endpoints');
  const mediaBindings = createTrustedMediaBindings({ registry: registry.reader, reconciler, environment });
  discovery.register(media, reconciler);
  unlisten = media.subscribe(() => {
    if (disposed || !requested || pending) return;
    pending = true;
    discovery.cancel('browser.media');
    queueMicrotask(() => {
      pending = false;
      if (!disposed && requested) discovery.refresh('browser.media').catch(() => {});
    });
  });
  const consumer = Object.freeze({
    providers: () => discovery.list(),
    status: id => discovery.status(id),
    refresh(id, mode = 'passive') { requested = requested || id === 'browser.media'; return discovery.refresh(id, mode); },
    cancel: id => discovery.cancel(id),
    get: id => registry.reader.get(id), list: () => registry.reader.list(),
    query: query => registry.reader.query(query), queryChannels: query => registry.reader.queryChannels(query),
    subscribe: listener => registry.reader.subscribe(listener),
    permissions: permissions.consumer
  });
  const authorizePlatformMedia = createMediaAuthorization(environment, permissions.admin, () => disposed, () => discovery.refresh('browser.media'));
  const enrolled = new WeakSet();
  async function authorizeMedia(principal, kind) {
    const result = await authorizePlatformMedia(principal, kind);
    if (kind === 'audio' && result.status === 'platform-granted') enrolled.add(principal);
    return result;
  }
  return Object.freeze({ consumer, trusted: Object.freeze({ registryAdmin: registry.admin, discovery, permissionAdmin: permissions.admin, authorizeMedia,
    createBoundConsumer: (principal, providerId) => createScopedDeviceConsumer(consumer, permissions.admin, principal, providerId),
    runProtected: (principal, operation, parameters, callback) => runProtectedOperation(permissions.admin, principal, operation, parameters, callback),
    configureMicrophone(principal, runtimeId, channels) { if (!enrolled.has(principal) || !permissions.admin.isPrincipalActive(principal)) throw new Error('Live microphone discovery enrollment is required'); return reconciler.configureMicrophone(runtimeId, channels); },
    openSampledSignalSession: acquisitions.open, openSampledSignalOutputSession: outputs.open, bindMicrophone: mediaBindings.bind, prepareAcquisitionReview: reviews.prepare }),
    dispose() { if (disposed) return; disposed = true; reviews.dispose(); acquisitions.dispose(); outputs.dispose(); mediaBindings.dispose(); unlisten(); discovery.dispose(); permissions.dispose(); registry.admin.dispose(); } });
}
