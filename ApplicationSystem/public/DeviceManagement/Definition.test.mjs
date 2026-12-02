// Nodevision/ApplicationSystem/public/DeviceManagement/Definition.test.mjs
// This module verifies safe definition serialization, instance references, and local composition checks without device creation.

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDeviceDefinition, parseDeviceDefinition, serializeDeviceDefinition } from './Definition.mjs';
import { normalizeInstanceReference } from './InstanceReference.mjs';
import { definitionFixture, instanceFixture, stateFixture } from './ContractFixtures.mjs';

const plain = value => JSON.parse(JSON.stringify(value));

test('one saved knob definition has independent instance identities and serializes without views', () => {
  const definition = definitionFixture();
  assert.deepEqual(plain(parseDeviceDefinition(serializeDeviceDefinition(definition))), definition);
  const first = normalizeInstanceReference(instanceFixture('knob-1'));
  const second = normalizeInstanceReference(instanceFixture('knob-2'));
  assert.equal(first.definitionId, second.definitionId);
  assert.notEqual(first.runtimeId, second.runtimeId);
  const lamp = definitionFixture(9);
  const views = [{ widget: 'panel-a', runtimeId: 'lamp-1' }, { widget: 'panel-b', runtimeId: 'lamp-1' }];
  assert.equal(views[0].runtimeId, views[1].runtimeId);
  assert.equal('views' in normalizeDeviceDefinition(lamp), false);
  const headless = stateFixture(10, { operation: 'ready' });
  assert.equal(headless.operation, 'ready');
});

test('composition distinguishes references and rejects locally provable errors', () => {
  const value = definitionFixture();
  value.components = [
    { slot: 'physical', kind: 'existing-device', ref: 'scope-1', providerId: 'scope.provider' },
    { slot: 'virtual', kind: 'owned-definition', ref: 'lamp-definition' },
    { slot: 'reusable', kind: 'definition', ref: 'other-definition' }
  ];
  assert.equal(normalizeDeviceDefinition(value).components.length, 3);
  value.components[1].slot = 'physical'; assert.throws(() => normalizeDeviceDefinition(value), /duplicate/);
  value.components[1].slot = 'virtual'; value.components[1].ref = value.definitionId;
  assert.throws(() => normalizeDeviceDefinition(value), /self-reference/);
  value.components[1].ref = '../evil.js'; assert.throws(() => normalizeDeviceDefinition(value), /opaque identifier/);
  delete value.components[0].providerId; assert.throws(() => normalizeDeviceDefinition(value), /provider identity/);
});

test('untrusted definitions reject execution, resource references, invalid config and versions', () => {
  let value = definitionFixture(); value.schemaVersion = '2.0'; assert.throws(() => normalizeDeviceDefinition(value), /schemaVersion/);
  value = definitionFixture(); value.providerModule = 'https://evil.test/code.js'; assert.throws(() => normalizeDeviceDefinition(value), /unknown field/);
  value = definitionFixture(); value.initialState.value = () => {}; assert.throws(() => normalizeDeviceDefinition(value), /JSON data/);
  value = definitionFixture(); value.initialState.value = 'https://evil.test/'; assert.throws(() => normalizeDeviceDefinition(value), /inert scalar/);
  value = definitionFixture(); value.configuration.sensitivity = 5; assert.throws(() => normalizeDeviceDefinition(value), /outside bounds/);
  value = definitionFixture(); value.metadata = { handle: new Date() }; assert.throws(() => normalizeDeviceDefinition(value), /plain object/);
  value = definitionFixture(); value.metadata = { resource: 'https://example.test/file' }; assert.throws(() => normalizeDeviceDefinition(value), /resource references/);
  value = definitionFixture(); value.origin = 'physical'; assert.throws(() => normalizeDeviceDefinition(value), /origin/);
  assert.throws(() => normalizeInstanceReference(instanceFixture('../other')), /opaque identifier/);
});
