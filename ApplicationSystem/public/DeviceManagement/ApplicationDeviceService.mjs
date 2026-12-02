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

export function createApplicationDeviceService(environment = globalThis) {
  const registry = createDeviceRegistry();
  const discovery = createDiscoveryCoordinator();
  const permissions = createPermissionManager(registry.reader);
  const media = createMediaDiscovery(environment);
  const handle = registry.admin.registerProvider({ id: 'browser.media', name: media.info.name, interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  handle.registerAdapter({ id: 'media-endpoints', name: 'Browser media enumeration', interfaceVersion: '1.0' });
  let disposed = false, requested = false, pending = false;
  let unlisten = () => {};
  const disposeMedia = media.dispose.bind(media);
  media.dispose = () => { unlisten(); disposeMedia(); handle.deregister(); };
  discovery.register(media, createDiscoveryReconciler(handle, 'media-endpoints'));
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
  const authorizeMedia = createMediaAuthorization(environment, permissions.admin, () => disposed, () => discovery.refresh('browser.media'));
  return Object.freeze({ consumer, trusted: Object.freeze({ registryAdmin: registry.admin, discovery, permissionAdmin: permissions.admin, authorizeMedia,
    createBoundConsumer: (principal, providerId) => createScopedDeviceConsumer(consumer, permissions.admin, principal, providerId),
    runProtected: (principal, operation, parameters, callback) => runProtectedOperation(permissions.admin, principal, operation, parameters, callback) }),
    dispose() { if (disposed) return; disposed = true; unlisten(); discovery.dispose(); permissions.dispose(); registry.admin.dispose(); } });
}
