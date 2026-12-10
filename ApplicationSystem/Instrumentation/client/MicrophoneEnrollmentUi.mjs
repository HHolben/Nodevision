// Nodevision/ApplicationSystem/Instrumentation/client/MicrophoneEnrollmentUi.mjs
// This module manages an explicit one-use browser-media discovery review for the protected recorder.

import { mediaAuthorizationOperation } from '../../public/DeviceManagement/MediaAuthorization.mjs';

export function createMicrophoneEnrollmentUi({ service, document, owner, status, refresh, canUseMicrophone, canEnroll }) {
  const el = id => document.getElementById(id), admin = service.trusted.permissionAdmin;
  let principal = admin.createPrincipal(owner, 'Protected microphone discovery');
  let disposed = false, enrolled = false, generation = 0, grant;
  const run = fn => async event => { try { await fn(event); } catch (error) { if (!disposed) status(error.message || 'Microphone enrollment failed.'); } };
  el('enroll').addEventListener('click', run(event => {
    if (!event.isTrusted) throw Error('Enrollment requires a direct user action.');
    if (!canUseMicrophone()) throw Error('Microphone enrollment is disabled by the protected launch policy.');
    if (!canEnroll()) throw Error('Finish or discard the current recording before enrollment.');
    if (grant) throw Error('Microphone enrollment is already pending.');
    el('enrollment-review').showModal();
  }));
  el('enroll-approve').addEventListener('click', run(async event => {
    if (!event.isTrusted || !el('enrollment-review').open || grant) throw Error('Enrollment approval requires a direct user action.');
    enrolled = false;
    admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Protected microphone discovery');
    const request = service.consumer.permissions.request(principal, mediaAuthorizationOperation('audio'), { duration: 'once' });
    grant = admin.decide(request, 'granted').ruleId; const current = ++generation;
    status('Awaiting browser microphone permission for discovery.');
    const pending = service.trusted.authorizeMedia(principal, 'audio');
    el('enrollment-review').close();
    let result;
    try { result = await pending; }
    catch (error) { if (!disposed && current === generation) { admin.revoke(grant); grant = undefined; } throw error; }
    if (disposed) return;
    if (current !== generation) { if (result.status === 'cleanup-failed') status('Cancelled enrollment could not stop every microphone track; the device may still be in use.'); return; }
    grant = undefined; enrolled = result.status === 'platform-granted';
    status(enrolled ? 'Microphone discovery authorized; temporary tracks stopped. Select a specific input.' : `Microphone enrollment: ${result.status}.`);
    if (enrolled) await refresh();
  }));
  el('enroll-cancel').addEventListener('click', run(event => {
    if (!event.isTrusted) throw Error('Cancellation requires a direct user action.');
    if (el('enrollment-review').open) el('enrollment-review').close();
    if (grant) { generation++; admin.revoke(grant); grant = undefined; status('Microphone enrollment cancelled; a late stream will be stopped.'); }
  }));
  el('enroll-dialog-cancel').addEventListener('click', run(event => {
    if (!event.isTrusted) throw Error('Cancellation requires a direct user action.');
    el('enrollment-review').close();
  }));
  return Object.freeze({
    get enrolled() { return enrolled && !disposed; },
    get pending() { return Boolean(grant) || el('enrollment-review').open; },
    async prepare(runtimeId, channels, processing, graphMode) {
      if (disposed || !enrolled) throw Error('Enroll microphone discovery before recording.');
      const channelIds = service.trusted.configureMicrophone(principal, runtimeId, channels);
      const binding = await service.trusted.bindMicrophone(runtimeId);
      return { binding, channelIds, adapter: binding.createAdapter({ channelIds, processing, graphMode }) };
    },
    dispose() { if (disposed) return; disposed = true; generation++; if (grant) admin.revoke(grant); admin.disposePrincipal(principal); }
  });
}
