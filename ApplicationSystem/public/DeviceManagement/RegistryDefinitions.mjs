// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryDefinitions.mjs
// This module validates software-definition reference graphs and reports unresolved component references for registry snapshots.

function key(providerId, definitionId) {
  return JSON.stringify([providerId, definitionId]);
}

export function validateDefinitionGraph(providers, candidate) {
  const visiting = new Set();
  const visited = new Set();
  function visit(providerId, definitionId, depth) {
    if (depth > 256) throw new RangeError('definition composition: nesting exceeds limit');
    const identity = key(providerId, definitionId);
    if (visiting.has(identity)) throw new TypeError('definition composition: circular reference');
    if (visited.has(identity)) return;
    visiting.add(identity);
    const definition = providerId === candidate.providerId && definitionId === candidate.definitionId
      ? candidate : providers.get(providerId)?.definitions.get(definitionId);
    for (const item of definition?.components || []) {
      if (item.kind !== 'existing-device') visit(item.providerId || providerId, item.ref, depth + 1);
    }
    visiting.delete(identity);
    visited.add(identity);
  }
  visit(candidate.providerId, candidate.definitionId, 0);
}

export function unresolvedDefinitionComponents(providers, records, instance) {
  if (!instance) return [];
  const unresolved = [];
  const seen = new Set();
  const pending = [[instance.definitionProviderId, instance.definitionId]];
  while (pending.length) {
    const [providerId, definitionId] = pending.pop();
    const identity = key(providerId, definitionId);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const definition = providers.get(providerId)?.definitions.get(definitionId);
    if (!definition) { unresolved.push(`definition:${providerId}:${definitionId}`); continue; }
    for (const item of definition.components || []) {
      const owner = item.providerId || providerId;
      if (item.kind === 'existing-device') {
        if (records.get(item.ref)?.descriptor.identity.providerId !== owner) unresolved.push(`device:${owner}:${item.ref}`);
      } else {
        if (item.kind === 'owned-definition') unresolved.push(`owned-instance:${owner}:${item.ref}`);
        pending.push([owner, item.ref]);
      }
    }
  }
  return unresolved;
}
