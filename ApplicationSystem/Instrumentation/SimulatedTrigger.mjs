// Nodevision/ApplicationSystem/Instrumentation/SimulatedTrigger.mjs
// Simulated edge triggering searches a bounded deterministic signal and places the crossing sample at time zero.

export function captureSimulatedSignal(snapshot, { sampleRate, frames, trigger }) {
  const { mode = 'immediate', thresholdVolts = 0, pretriggerFrames = 0, timeoutFrames = sampleRate } = trigger || {};
  if (!snapshot?.enabled || typeof snapshot.sample !== 'function' || !Number.isSafeInteger(sampleRate) || sampleRate < 1 || !Number.isSafeInteger(frames) || frames < 1 || frames > 4_000_000 ||
      !['immediate', 'rising', 'falling'].includes(mode) || !Number.isFinite(thresholdVolts) || !Number.isSafeInteger(pretriggerFrames) || pretriggerFrames < 0 || pretriggerFrames >= frames ||
      !Number.isSafeInteger(timeoutFrames) || timeoutFrames < 1 || timeoutFrames > 1_000_000) throw TypeError('Invalid simulated trigger.');
  let triggerIndex = 0;
  if (mode !== 'immediate') {
    let previous = snapshot.sample((pretriggerFrames - 1) / sampleRate), found = false;
    for (let i = pretriggerFrames; i < pretriggerFrames + timeoutFrames; i++) {
      const current = snapshot.sample(i / sampleRate);
      if (!Number.isFinite(previous) || !Number.isFinite(current)) throw Error('Non-finite simulated trigger signal.');
      if (mode === 'rising' ? previous < thresholdVolts && current >= thresholdVolts : previous >= thresholdVolts && current < thresholdVolts) { triggerIndex = i; found = true; break; }
      previous = current;
    }
    if (!found) throw Error('Simulated trigger timed out.');
  }
  const first = mode === 'immediate' ? 0 : triggerIndex - pretriggerFrames;
  const samples = Float32Array.from({ length: frames }, (_, index) => snapshot.sample((first + index) / sampleRate));
  return Object.freeze({ samples, origin: mode === 'immediate' ? 0 : -pretriggerFrames / sampleRate, triggerIndex: mode === 'immediate' ? null : pretriggerFrames, revision: snapshot.revision });
}
