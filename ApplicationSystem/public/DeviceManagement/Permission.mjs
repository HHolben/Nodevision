// Nodevision/ApplicationSystem/public/DeviceManagement/Permission.mjs
// This module validates permission records and compares principal claims with caller-supplied trusted context without granting access.

import { DECISION_SCHEMA, REQUEST_SCHEMA } from './PermissionSchema.mjs';
import { checkRef, checkTime, checkUnique, normalize } from './ContractTools.mjs';

function validateScope(scope) {
  for (const key of ['principalId', 'sessionId', 'runtimeId', 'providerId']) checkRef(scope[key], `$.scope.${key}`);
  const { kind, ids } = scope.channel;
  if (kind === 'device' && ids !== undefined) throw new TypeError('$.scope.channel: device scope must not contain ids');
  if (kind === 'channel' && ids?.length !== 1) throw new TypeError('$.scope.channel: exactly one channel required');
  if (kind === 'channels' && (!ids || ids.length < 1)) throw new TypeError('$.scope.channel: channel ids required');
  for (const id of ids || []) checkRef(id, '$.scope.channel.ids');
  checkUnique(ids || [], '$.scope.channel.ids');
}

function validateDuration(duration) {
  if (duration.kind === 'until' && duration.expiresAt === undefined) throw new TypeError('$.duration: expiry required');
  if (!['until', 'session'].includes(duration.kind) && duration.expiresAt !== undefined) throw new TypeError('$.duration: expiry applies only to until or session duration');
  if (duration.expiresAt !== undefined) checkTime(duration.expiresAt, '$.duration.expiresAt');
}

export function normalizePermissionRequest(input) {
  const value = normalize(input, REQUEST_SCHEMA);
  checkRef(value.requestId, '$.requestId');
  checkRef(value.consumer.id, '$.consumer.id');
  validateScope(value.scope);
  validateDuration(value.duration);
  checkTime(value.requestedAt, '$.requestedAt');
  return value;
}

export function normalizePermissionDecision(input) {
  const value = normalize(input, DECISION_SCHEMA);
  checkRef(value.requestId, '$.requestId');
  validateScope(value.scope);
  validateDuration(value.duration);
  checkTime(value.decidedAt, '$.decidedAt');
  checkTime(value.provenance.recordedAt, '$.provenance.recordedAt');
  if (value.provenance.actorId !== undefined) checkRef(value.provenance.actorId, '$.provenance.actorId');
  if (value.revokedAt !== undefined) checkTime(value.revokedAt, '$.revokedAt');
  if (value.decision === 'revoked' && value.revokedAt === undefined) throw new TypeError('$.revokedAt: required for revoked decision');
  if (value.decision !== 'revoked' && value.revokedAt !== undefined) throw new TypeError('$.revokedAt: requires revoked decision');
  if (value.revokedAt !== undefined && value.revokedAt < value.decidedAt) throw new TypeError('$.revokedAt: before decision');
  return value;
}

// This comparison is meaningful only when context comes from a trusted authentication boundary.
export function matchesTrustedPrincipal(request, trustedContext) {
  const value = normalizePermissionRequest(request);
  if (!trustedContext || typeof trustedContext !== 'object') return false;
  return value.scope.principalId === trustedContext.principalId && value.scope.sessionId === trustedContext.sessionId &&
    value.consumer.kind === trustedContext.consumerKind && value.consumer.id === trustedContext.consumerId;
}
