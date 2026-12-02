// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionConstraints.mjs
// This module validates and evaluates the supported operation constraints used by the in-memory permission manager.

import { copyJson } from './ValidateValue.mjs';

const allowed = new Set(['minimum', 'maximum', 'maxAmplitude', 'maxRate', 'maxDuration', 'modes', 'readOnly', 'access']);
const parameters = new Set(['value', 'amplitude', 'rate', 'duration', 'mode', 'access']);

export function validateConstraints(input = {}) {
  const constraints = copyJson(input);
  if (!constraints || Array.isArray(constraints) || typeof constraints !== 'object') throw new TypeError('constraints must be an object');
  for (const [key, value] of Object.entries(constraints)) {
    if (!allowed.has(key)) throw new TypeError(`unsupported constraint: ${key}`);
    if (['minimum', 'maximum', 'maxAmplitude', 'maxRate', 'maxDuration'].includes(key) && (typeof value !== 'number' || !Number.isFinite(value))) throw new TypeError(`invalid constraint: ${key}`);
    if (['maxAmplitude', 'maxRate', 'maxDuration'].includes(key) && value < 0) throw new TypeError(`negative constraint: ${key}`);
    if (key === 'readOnly' && typeof value !== 'boolean') throw new TypeError('invalid readOnly constraint');
    if (key === 'access' && !['shared', 'exclusive'].includes(value)) throw new TypeError('invalid access constraint');
    if (key === 'modes' && (!Array.isArray(value) || !value.length || value.some(mode => typeof mode !== 'string' || !mode))) throw new TypeError('invalid modes constraint');
  }
  if (constraints.minimum !== undefined && constraints.maximum !== undefined && constraints.minimum > constraints.maximum) throw new TypeError('constraint minimum exceeds maximum');
  return constraints;
}

export function checkConstraints(constraints, input = {}, accessMode) {
  const params = copyJson(input);
  if (!params || Array.isArray(params) || typeof params !== 'object') return 'invalid parameters';
  for (const [key, value] of Object.entries(params)) {
    if (!parameters.has(key)) return `unsupported parameter: ${key}`;
    if (['value', 'amplitude', 'rate', 'duration'].includes(key) && (typeof value !== 'number' || !Number.isFinite(value))) return `invalid parameter: ${key}`;
    if (['rate', 'duration'].includes(key) && value < 0) return `invalid parameter: ${key}`;
    if (['mode', 'access'].includes(key) && typeof value !== 'string') return `invalid parameter: ${key}`;
  }
  if (constraints.readOnly && !['read', 'subscribe', 'discover'].includes(accessMode)) return 'read-only constraint';
  if (constraints.minimum !== undefined && (params.value === undefined || params.value < constraints.minimum)) return 'minimum constraint';
  if (constraints.maximum !== undefined && (params.value === undefined || params.value > constraints.maximum)) return 'maximum constraint';
  if (constraints.maxAmplitude !== undefined && (params.amplitude === undefined || Math.abs(params.amplitude) > constraints.maxAmplitude)) return 'amplitude constraint';
  if (constraints.maxRate !== undefined && (params.rate === undefined || params.rate > constraints.maxRate)) return 'rate constraint';
  if (constraints.maxDuration !== undefined && (params.duration === undefined || params.duration > constraints.maxDuration)) return 'duration constraint';
  if (constraints.modes && !constraints.modes.includes(params.mode)) return 'mode constraint';
  if (constraints.access && params.access !== constraints.access) return 'access constraint';
  return null;
}
