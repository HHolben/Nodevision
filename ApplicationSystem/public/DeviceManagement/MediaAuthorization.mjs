// Nodevision/ApplicationSystem/public/DeviceManagement/MediaAuthorization.mjs
// This module coordinates trusted user-initiated browser media authorization and stops all temporary discovery tracks.

const specs = {
  audio: { capability: 'discovery.media-audio', method: 'getUserMedia', constraints: { audio: true, video: false } },
  video: { capability: 'discovery.media-video', method: 'getUserMedia', constraints: { audio: false, video: true } },
  output: { capability: 'discovery.media-output', method: 'selectAudioOutput' }
};

export function mediaAuthorizationOperation(kind) {
  if (!specs[kind]) throw new TypeError('unsupported media authorization kind');
  return { target: 'provider', providerId: 'browser.media', capability: specs[kind].capability, operation: 'discovery', accessMode: 'discover' };
}

export function createMediaAuthorization(environment, permissions, isDisposed, refresh) {
  return function authorizeMedia(principal, kind) {
    const spec = specs[kind];
    if (!spec) return Promise.resolve({ status: 'unsupported' });
    const media = environment.navigator?.mediaDevices;
    if (isDisposed() || environment.isSecureContext === false || typeof media?.[spec.method] !== 'function') return Promise.resolve({ status: 'unsupported' });
    if (environment.navigator?.userActivation?.isActive !== true) return Promise.resolve({ status: 'interaction-required' });
    const grant = permissions.authorize(principal, mediaAuthorizationOperation(kind));
    if (grant.status !== 'granted') return Promise.resolve(grant);
    let pending;
    try { pending = spec.method === 'getUserMedia' ? media.getUserMedia(spec.constraints) : media.selectAudioOutput(); }
    catch (error) { return Promise.resolve({ status: error?.name === 'NotAllowedError' ? 'permission-denied' : 'platform-failure' }); }
    return Promise.resolve(pending).then(async result => {
      if (spec.method === 'getUserMedia') {
        let cleanupFailed = false;
        for (const track of result?.getTracks?.() || []) {
          try { track.stop(); if (track.readyState === 'live') cleanupFailed = true; }
          catch { cleanupFailed = true; }
        }
        if (cleanupFailed) return { status: 'cleanup-failed' };
      }
      if (isDisposed() || !permissions.isCurrent(grant)) return { status: 'invalidated' };
      permissions.recordPlatformObservation(kind, 'granted');
      try { await refresh(); } catch { /* Platform success remains distinct from discovery failure. */ }
      if (isDisposed() || !permissions.isCurrent(grant)) return { status: 'invalidated' };
      return { status: 'platform-granted' };
    }, error => {
      if (isDisposed() || !permissions.isCurrent(grant)) return { status: 'invalidated' };
      const mapped = { NotAllowedError: 'permission-denied', AbortError: 'cancelled', NotFoundError: 'unavailable', InvalidStateError: 'interaction-required' };
      const status = mapped[error?.name] || 'platform-failure';
      const observation = status === 'permission-denied' ? 'denied' : ['cancelled', 'unavailable'].includes(status) ? status : 'unknown';
      permissions.recordPlatformObservation(kind, observation);
      return { status };
    });
  };
}
