// Nodevision/ApplicationSystem/public/DeviceManagement/ScopedDeviceConsumer.mjs
// This module binds registry inventory access and discovery to a trusted-issued principal and explicit provider-scoped grants.

import { copyJson } from './ValidateValue.mjs';

export function createScopedDeviceConsumer(consumer, permissionAdmin, principal, providerId) {
  const scope = capability => ({ target: 'provider', providerId, capability, operation: 'discovery', accessMode: 'discover' });
  const discovery = scope('discovery.enumerate');
  const inventory = scope('discovery.inventory');
  const requireGrant = operation => {
    const grant = permissionAdmin.authorize(principal, operation);
    if (grant.status !== 'granted') throw new Error('Device information access denied');
    return grant;
  };
  const redact = snapshot => {
    if (!snapshot) return null;
    const value = copyJson(snapshot);
    if (value.state) delete value.state.authorization;
    return value;
  };
  const fixedOperation = operation => {
    const safe = copyJson(operation);
    if (safe?.target === 'provider' && safe.providerId !== providerId) throw new Error('Device provider access denied');
    if (safe?.target === 'device') {
      requireGrant(inventory);
      if (consumer.get(safe.runtimeId)?.descriptor.identity.providerId !== providerId) throw new Error('Device provider access denied');
    }
    return safe;
  };
  const fixedQuery = query => {
    const safe = copyJson(query || {});
    if (safe.providerId && safe.providerId !== providerId) throw new Error('Device provider access denied');
    safe.providerId = providerId;
    return safe;
  };
  return Object.freeze({
    requestDiscovery: options => consumer.permissions.request(principal, discovery, options),
    requestInventory: options => consumer.permissions.request(principal, inventory, options),
    request: (operation, options) => consumer.permissions.request(principal, fixedOperation(operation), options),
    evaluate: (operation, parameters) => consumer.permissions.evaluate(principal, fixedOperation(operation), parameters),
    async refresh() {
      const grant = requireGrant(discovery);
      const result = await consumer.refresh(providerId);
      return permissionAdmin.isCurrent(grant) ? result : { status: 'invalidated' };
    },
    status() { requireGrant(inventory); return consumer.status(providerId); },
    get(id) {
      requireGrant(inventory);
      const value = consumer.get(id);
      return value?.descriptor.identity.providerId === providerId ? redact(value) : null;
    },
    list() { requireGrant(inventory); return consumer.query({ providerId }).map(redact); },
    query(query) { requireGrant(inventory); return consumer.query(fixedQuery(query)).map(redact); },
    queryChannels(query) {
      requireGrant(inventory);
      return consumer.queryChannels(fixedQuery(query)).map(item => ({ ...copyJson(item), device: redact(item.device) }));
    },
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('listener required');
      requireGrant(inventory);
      let offEvents = () => {}, offPermissions = () => {}, closed = false;
      const close = () => { if (closed) return; closed = true; offEvents(); offPermissions(); };
      offEvents = consumer.subscribe(event => {
        if (event.device?.descriptor.identity.providerId !== providerId) return;
        try {
          requireGrant(inventory);
          listener({ type: event.type, device: redact(event.device) });
        } catch { close(); try { listener({ type: 'inventory.invalidated' }); } catch { /* Observer errors do not restore authority. */ } }
      });
      offPermissions = permissionAdmin.subscribe(event => {
        if (!['permission.revoked', 'permission.invalidated', 'permission.expired', 'principal.disposed'].includes(event.type)) return;
        // Permission events are delivered under the manager's mutation guard. Recheck
        // afterward: an unrelated principal's revocation must not close this view.
        queueMicrotask(() => {
          if (closed) return;
          try { requireGrant(inventory); }
          catch { close(); try { listener({ type: 'inventory.invalidated' }); } catch { /* Observer errors do not restore authority. */ } }
        });
      });
      return close;
    }
  });
}
