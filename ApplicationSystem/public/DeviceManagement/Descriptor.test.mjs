// Nodevision/ApplicationSystem/public/DeviceManagement/Descriptor.test.mjs
// This module tests device descriptor validation, serialization, and security properties using deterministic fixtures.

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDeviceDescriptor, parseDeviceDescriptor, serializeDeviceDescriptor } from './Descriptor.mjs';
import { CLASSIFICATIONS, CAPABILITIES, IDENTIFIER_PATTERN } from './Vocabulary.mjs';
import { deviceFixtures } from './Fixtures.mjs';

const fixture = index => deviceFixtures()[index];
const roundTrip = value => JSON.parse(serializeDeviceDescriptor(value));

test('all diverse fixtures validate and survive serialization', () => {
  for (const device of deviceFixtures()) assert.deepEqual(roundTrip(device), device);
  assert.equal(deviceFixtures().length, 14);
});

test('taxonomy identifiers are unique, stable paths and multiple categories work', () => {
  assert.equal(new Set(CLASSIFICATIONS).size, CLASSIFICATIONS.length);
  assert.ok(CLASSIFICATIONS.every(id => IDENTIFIER_PATTERN.test(id)));
  assert.ok(CAPABILITIES.every(id => IDENTIFIER_PATTERN.test(id)));
  assert.deepEqual(roundTrip(fixture(5)).classifications, ['device.embedded.microcontroller', 'device.measurement.data-acquisition']);
});

test('directions, multichannel and composition are independent of origin', () => {
  assert.equal(fixture(0).channels[0].direction, 'input');
  assert.equal(fixture(1).channels[0].direction, 'output');
  assert.equal(fixture(5).channels[0].direction, 'bidirectional');
  assert.equal(roundTrip(fixture(3)).channels.length, 2);
  assert.equal(roundTrip(fixture(11)).composition.components.length, 2);
  const physical = fixture(8); physical.origin = 'physical';
  assert.deepEqual(roundTrip(physical).channels, roundTrip(fixture(8)).channels);
});

test('unknown fields stay unknown and runtime and persistent identities remain separate', () => {
  const unknown = roundTrip(fixture(12));
  assert.equal('manufacturer' in unknown, false);
  assert.equal('persistentId' in unknown.identity, false);
  const device = fixture(0); device.identity.persistentId = 'local-private-id'; device.identity.persistentScope = 'local';
  assert.equal(roundTrip(device).identity.persistentId, 'local-private-id');
  assert.notEqual(device.identity.persistentId, device.identity.runtimeId);
});

test('schema, channel conflicts and contradictory values report paths', () => {
  const device = fixture(3);
  device.channels[1].id = device.channels[0].id;
  assert.throws(() => normalizeDeviceDescriptor(device), /channels.*duplicate/);
  const invalid = fixture(8); invalid.channels[0].range = { min: 2, max: 1 };
  assert.throws(() => normalizeDeviceDescriptor(invalid), /range.*minimum/);
  invalid.channels[0].range = { min: 0, max: 1 }; invalid.channels[0].timing = { mode: 'event', sampleRate: 2 };
  assert.throws(() => normalizeDeviceDescriptor(invalid), /event timing/);
  invalid.channels[0].timing = { mode: 'on-demand' };
  invalid.channels[0].direction = 'output';
  assert.throws(() => normalizeDeviceDescriptor(invalid), /contradicts direction/);
  invalid.schemaVersion = '2.0'; assert.throws(() => normalizeDeviceDescriptor(invalid), /schemaVersion/);
  invalid.schemaVersion = '1.0'; invalid.extra = true; assert.throws(() => normalizeDeviceDescriptor(invalid), /unknown field extra/);
});

test('untrusted values cannot execute or smuggle objects', () => {
  let called = false; const device = fixture(0);
  Object.defineProperty(device, 'model', { enumerable: true, get() { called = true; return 'x'; } });
  assert.throws(() => normalizeDeviceDescriptor(device), /data property/); assert.equal(called, false);
  const other = fixture(0); other.metadata = { callback: () => {} };
  assert.throws(() => normalizeDeviceDescriptor(other), /JSON data/);
  assert.throws(() => parseDeviceDescriptor('{"__proto__":{}}'), /forbidden key/);
  other.metadata = { handle: new Date() }; assert.throws(() => normalizeDeviceDescriptor(other), /plain object/);
  other.metadata = { value: Infinity }; assert.throws(() => normalizeDeviceDescriptor(other), /JSON data/);
});

test('capability declarations do not contain or create grants', () => {
  const device = fixture(0); device.capabilities.push({ id: 'acquisition.scalar', support: 'hardware' });
  assert.equal('permissions' in normalizeDeviceDescriptor(device), false);
  device.permissions = ['acquisition']; assert.throws(() => normalizeDeviceDescriptor(device), /unknown field permissions/);
});

test('normalization is detached and performs no hardware access', () => {
  const device = fixture(0); const result = normalizeDeviceDescriptor(device);
  result.channels[0].id = 'changed'; assert.equal(device.channels[0].id, 'audio');
  assert.deepEqual(JSON.parse(serializeDeviceDescriptor(parseDeviceDescriptor(JSON.stringify(device)))), device);
});
