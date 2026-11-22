// Optional per-pointer activation diagnostics. No event buffers are allocated
// unless window.__nvMidiActivationProfile is explicitly enabled.
export function beginMidiActivation(event) {
  const profile = globalThis.window?.__nvMidiActivationProfile;
  if (!profile?.enabled || !event?.target?.closest?.('.panel-cell')) return;
  profile.nextId = (profile.nextId || 0) + 1;
  profile.currentId = profile.nextId;
  profile.records ||= [];
  performance.mark(`nv-midi-activation-${profile.currentId}-pointerdown`);
  profile.records.push({ id: profile.currentId, stage: 'pointerdown', time: performance.now() });
}
export function markMidiActivation(stage, detail = {}) {
  const profile = globalThis.window?.__nvMidiActivationProfile;
  if (!profile?.enabled || !profile.currentId) return;
  profile.records.push({ id: profile.currentId, stage, time: performance.now(), ...detail });
}
export function measureMidiActivation(stage, fn) {
  const profile = globalThis.window?.__nvMidiActivationProfile;
  if (!profile?.enabled || !profile.currentId) return fn();
  const id = profile.currentId, start = performance.now();
  const stack = profile.captureStacks && stage === "toolbar:update" ? new Error().stack : undefined;
  try { return fn(); }
  finally { profile.records.push({ id, stage, time: start, duration: performance.now() - start, ...(stack ? { stack } : {}) }); }
}
