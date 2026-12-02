// Nodevision/ApplicationSystem/public/DeviceManagement/DefinitionSchema.mjs
// This module specifies the serializable schema for virtual and simulated device definitions and composition references.

import { choice, list, object } from './ContractTools.mjs';

const configValue = 'json';
const constraint = object({ key: 'string', type: choice('number', 'boolean', 'enum'), min: 'number', max: 'number', choices: list('string') }, ['key', 'type']);
const component = object({ slot: 'string', kind: choice('owned-definition', 'existing-device', 'definition'), ref: 'string', providerId: 'string' }, ['slot', 'kind', 'ref']);
export const DEFINITION_SCHEMA = object({
  schemaVersion: choice('1.0'), definitionId: 'string', typeId: 'identifier', providerId: 'string', name: 'string',
  origin: choice('virtual', 'simulated'), classifications: list('identifier'), capabilities: list('json'), channels: list('json'),
  configuration: configValue, configurationConstraints: list(constraint), initialState: configValue,
  components: list(component), metadata: 'json'
}, ['schemaVersion', 'definitionId', 'typeId', 'providerId', 'name', 'origin', 'classifications', 'capabilities', 'channels', 'configurationConstraints']);
