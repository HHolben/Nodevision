// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryComposition.mjs
// This module checks locally resolvable composite references and reports missing components without inventing operational readiness.

import { checkRef, checkUnique } from './ContractTools.mjs';

export function validateComposition(records, runtimeId, descriptor) {
  const components = descriptor.composition?.components || [];
  for (const item of components) checkRef(item.runtimeId, 'composition.runtimeId');
  checkUnique(components.map(item => item.runtimeId), 'composition.components');
  const visiting = new Set();
  const visited = new Set();
  function visit(id, depth) {
    if (depth > 256) throw new RangeError('composition: nesting exceeds limit');
    if (visiting.has(id)) throw new TypeError('composition: circular device reference');
    if (visited.has(id)) return;
    visiting.add(id);
    const current = id === runtimeId ? descriptor : records.get(id)?.descriptor;
    for (const component of current?.composition?.components || []) visit(component.runtimeId, depth + 1);
    visiting.delete(id);
    visited.add(id);
  }
  visit(runtimeId, 0);
}

export function compositionStatus(records, descriptor) {
  const unresolved = new Set();
  const visited = new Set();
  const pending = [descriptor];
  while (pending.length) {
    const current = pending.pop();
    for (const component of current.composition?.components || []) {
      if (visited.has(component.runtimeId)) continue;
      visited.add(component.runtimeId);
      const record = records.get(component.runtimeId);
      if (record) pending.push(record.descriptor);
      else unresolved.add(component.runtimeId);
    }
  }
  return { status: unresolved.size ? 'incomplete' : 'resolved', unresolved: [...unresolved] };
}
