// Nodevision/ApplicationSystem/public/DeviceManagement/Definition.mjs
// This module validates inert software device definitions and their local configuration and composition references.

import { normalizeDeviceDescriptor } from './Descriptor.mjs';
import { DEFINITION_SCHEMA } from './DefinitionSchema.mjs';
import { checkRef, checkUnique, normalize, parseContract } from './ContractTools.mjs';

function validateConfiguration(definition) {
  const constraints = definition.configurationConstraints;
  for (const rule of constraints) {
    checkRef(rule.key, '$.configurationConstraints.key');
    if (rule.type !== 'number' && (rule.min !== undefined || rule.max !== undefined)) throw new TypeError('configuration constraint: numeric bounds require number type');
    if (rule.type !== 'enum' && rule.choices !== undefined) throw new TypeError('configuration constraint: choices require enum type');
    if (rule.type === 'enum' && (!rule.choices?.length || new Set(rule.choices).size !== rule.choices.length)) throw new TypeError('configuration constraint: unique enum choices required');
    for (const option of rule.choices || []) checkRef(option, '$.configurationConstraints.choices');
    if (rule.min !== undefined && rule.max !== undefined && rule.min > rule.max) throw new TypeError('configuration constraint: minimum exceeds maximum');
  }
  checkUnique(constraints.map(rule => rule.key), '$.configurationConstraints');
  const config = definition.configuration;
  if (config === undefined) return;
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new TypeError('$.configuration: expected object');
  for (const [key, value] of Object.entries(config)) {
    const rule = constraints.find(item => item.key === key);
    if (!rule) throw new TypeError(`$.configuration.${key}: no constraint`);
    if (rule.type === 'enum' ? !rule.choices.includes(value) : typeof value !== rule.type) throw new TypeError(`$.configuration.${key}: invalid value`);
    if (rule.type === 'number' && ((rule.min !== undefined && value < rule.min) || (rule.max !== undefined && value > rule.max))) throw new TypeError(`$.configuration.${key}: outside bounds`);
  }
}

// Extension metadata is inert; resource-like references require a future explicit contract.
function validateMetadata(value, path) {
  if (typeof value === 'string' && (/[\\/]/.test(value) || /^[a-z][a-z0-9+.-]*:/i.test(value))) {
    throw new TypeError(`${path}: resource references are not supported`);
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) validateMetadata(child, `${path}.${key}`);
  }
}

function validateComponents(definition) {
  const components = definition.components || [];
  checkUnique(components.map(item => item.slot), '$.components.slot');
  for (const item of components) {
    checkRef(item.slot, '$.components.slot');
    checkRef(item.ref, '$.components.ref');
    if (item.providerId !== undefined) checkRef(item.providerId, '$.components.providerId');
    if (item.kind !== 'existing-device' && item.ref === definition.definitionId && (!item.providerId || item.providerId === definition.providerId)) throw new TypeError('$.components: direct self-reference');
    if (item.kind === 'existing-device' && !item.providerId) throw new TypeError('$.components: existing device requires provider identity');
  }
}

export function normalizeDeviceDefinition(input) {
  const value = normalize(input, DEFINITION_SCHEMA);
  checkRef(value.definitionId, '$.definitionId');
  checkRef(value.providerId, '$.providerId');
  normalizeDeviceDescriptor({ schemaVersion: '1.0', identity: { runtimeId: 'validation', providerId: value.providerId }, origin: value.origin, classifications: value.classifications, capabilities: value.capabilities, channels: value.channels });
  validateConfiguration(value);
  validateMetadata(value.metadata, '$.metadata');
  for (const channel of value.channels) validateMetadata(channel.metadata, '$.channels.metadata');
  if (value.initialState !== undefined) {
    const state = value.initialState;
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('$.initialState: expected channel values');
    for (const [id, initial] of Object.entries(state)) {
      if (!value.channels.some(channel => channel.id === id)) throw new TypeError('$.initialState: unknown channel');
      if (initial !== null && typeof initial !== 'boolean' && typeof initial !== 'number' &&
          !(typeof initial === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(initial))) {
        throw new TypeError('$.initialState: expected inert scalar channel value');
      }
    }
  }
  validateComponents(value);
  return value;
}

export const parseDeviceDefinition = json => parseContract(json, normalizeDeviceDefinition);
export const serializeDeviceDefinition = value => JSON.stringify(normalizeDeviceDefinition(value));
