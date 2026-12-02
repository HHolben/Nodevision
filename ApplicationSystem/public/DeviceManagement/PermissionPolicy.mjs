// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionPolicy.mjs
// This module applies deterministic denial precedence and validates operation constraints for scoped in-memory permissions.

import { checkConstraints } from './PermissionConstraints.mjs';
import { scopeMatches } from './PermissionScope.mjs';

export function evaluatePolicy(rules, principal, scope, parameters, now) {
  const applicable = rules.filter(rule => rule.principalId === principal.id && rule.sessionId === principal.sessionId && scopeMatches(rule.scope, scope));
  const restriction = applicable.find(rule => ['denied', 'revoked'].includes(rule.status) && (!rule.expiresAt || rule.expiresAt > now));
  if (restriction) return { status: 'denied', reason: restriction.status };
  const activeGrants = applicable.filter(rule => rule.status === 'granted' && (!rule.expiresAt || rule.expiresAt > now));
  for (const rule of activeGrants) {
    if (rule.scope.descriptorRevision !== scope.descriptorRevision) return { status: 'denied', reason: 'device revision changed' };
    const reason = checkConstraints(rule.constraints, parameters, scope.accessMode);
    if (reason) return { status: 'denied', reason };
  }
  const eligible = activeGrants.filter(rule => !rule.used);
  const ordered = eligible.sort((a, b) => Number(Boolean(b.scope.channelId)) - Number(Boolean(a.scope.channelId)));
  if (!ordered.length) return { status: 'denied', reason: 'no applicable grant' };
  return { status: 'granted', reason: 'matching grant', rule: ordered[0] };
}
