// Nodevision/ApplicationSystem/public/DeviceManagement/Permission.test.mjs
// This module tests permission data contracts and principal binding without authorizing or contacting any device.

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePermissionRequest, normalizePermissionDecision, matchesTrustedPrincipal } from './Permission.mjs';
import { requestFixture, decisionFixture } from './ContractFixtures.mjs';

const trusted = { principalId: 'principal-1', sessionId: 'session-1', consumerKind: 'editor', consumerId: 'wav-editor' };

test('channel-specific acquisition and monitoring scopes are separate from control', () => {
  const request = requestFixture();
  assert.equal(normalizePermissionRequest(request).scope.channel.ids[0], 'audio');
  const monitor = requestFixture();
  monitor.scope.operation = 'monitoring'; monitor.scope.capability = 'monitoring.status'; monitor.scope.accessMode = 'subscribe';
  assert.equal(normalizePermissionRequest(monitor).scope.operation, 'monitoring');
  assert.notEqual(monitor.scope.operation, 'actuation');
  request.scope.channel.ids = ['audio', 'video']; assert.throws(() => normalizePermissionRequest(request), /exactly one/);
  request.scope.channel.ids = ['../audio']; assert.throws(() => normalizePermissionRequest(request), /opaque identifier/);
});

test('decision, expiry, revocation, and platform permission remain distinct data', () => {
  const expired = decisionFixture();
  assert.equal(normalizePermissionDecision(expired).decision, 'expired');
  assert.equal(expired.duration.kind, 'session');
  const speakerRequest = requestFixture();
  speakerRequest.scope.runtimeId = 'fixture-speaker'; speakerRequest.scope.operation = 'generation';
  speakerRequest.scope.capability = 'generation.sampled-signal'; speakerRequest.scope.accessMode = 'write';
  const speaker = decisionFixture(speakerRequest); speaker.decision = 'granted'; speaker.platformPermission = 'unknown';
  assert.equal(normalizePermissionDecision(speaker).platformPermission, 'unknown');
  speaker.decision = 'revoked'; speaker.revokedAt = 3000;
  assert.equal(normalizePermissionDecision(speaker).revokedAt, 3000);
  delete speaker.revokedAt; assert.throws(() => normalizePermissionDecision(speaker), /revokedAt/);
});

test('principal labels cannot authenticate a forged subsystem claim', () => {
  const request = requestFixture(); assert.equal(matchesTrustedPrincipal(request, trusted), true);
  request.consumer = { kind: 'subsystem', id: 'trusted-system', label: 'system' };
  assert.equal(matchesTrustedPrincipal(request, trusted), false);
  assert.equal(matchesTrustedPrincipal(request, null), false);
  assert.doesNotThrow(() => normalizePermissionRequest(request));
  request.scope.principalId = '../system'; assert.throws(() => normalizePermissionRequest(request), /opaque identifier/);
});

test('well-formed records do not perform authorization or create a grant', () => {
  const request = normalizePermissionRequest(requestFixture());
  assert.equal('decision' in request, false);
  assert.throws(() => normalizePermissionRequest({ ...requestFixture(), authorized: true }), /unknown field/);
  const invalid = decisionFixture(); invalid.duration = { kind: 'until' };
  assert.throws(() => normalizePermissionDecision(invalid), /expiry required/);
});
