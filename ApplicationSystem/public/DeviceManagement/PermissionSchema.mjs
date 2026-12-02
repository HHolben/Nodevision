// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionSchema.mjs
// This module defines serializable permission request and decision structures without asserting their authority.

import { choice, list, object } from './ContractTools.mjs';
import { PERMISSION_OPERATIONS } from './Vocabulary.mjs';

export const duration = object({ kind: choice('once', 'session', 'until', 'persistent'), expiresAt: 'number' }, ['kind']);
export const scope = object({
  principalId: 'string', sessionId: 'string', runtimeId: 'string', providerId: 'string',
  channel: object({ kind: choice('device', 'channel', 'channels'), ids: list('string') }, ['kind']),
  capability: 'identifier', operation: choice(...PERMISSION_OPERATIONS),
  accessMode: choice('read', 'write', 'execute', 'subscribe', 'discover'), constraints: 'json'
}, ['principalId', 'sessionId', 'runtimeId', 'providerId', 'channel', 'capability', 'operation', 'accessMode']);
const consumer = object({ kind: choice('editor', 'widget', 'document', 'subsystem', 'other'), id: 'string', label: 'string' }, ['kind', 'id']);
const provenance = object({ source: choice('user', 'policy', 'system', 'unknown'), actorId: 'string', reason: 'string', recordedAt: 'number' }, ['source', 'recordedAt']);
export const REQUEST_SCHEMA = object({ schemaVersion: choice('1.0'), requestId: 'string', scope, consumer, duration, parameters: 'json', requestedAt: 'number' }, ['schemaVersion', 'requestId', 'scope', 'consumer', 'duration', 'requestedAt']);
export const DECISION_SCHEMA = object({ schemaVersion: choice('1.0'), requestId: 'string', scope, duration, decision: choice('granted', 'denied', 'prompt-required', 'expired', 'revoked', 'unavailable', 'unsupported', 'unknown'), platformPermission: choice('granted', 'denied', 'prompt-required', 'unavailable', 'unsupported', 'unknown'), provenance, decidedAt: 'number', revokedAt: 'number' }, ['schemaVersion', 'requestId', 'scope', 'duration', 'decision', 'platformPermission', 'provenance', 'decidedAt']);
