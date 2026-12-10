// Nodevision/ApplicationSystem/Instrumentation/client/ScopeRecordingSession.mjs
// This module stages an already reviewed, cleaned-up simulated scope capture as a recording result.
export function createScopeRecordingSession(recording, onUpdate) {
  let result = { ...recording, frames: recording.channels[0].length };
  return Object.freeze({
    state: 'completed', reason: 'Reviewed simulated scope capture staged', cleanupStatus: 'adapter-stop-completed', closed: Promise.resolve(),
    async start() { onUpdate({ frames: result.frames, cleanupStatus: 'adapter-stop-completed' }); },
    takeResult() { const value = result; result = null; return value; },
    async stop() {}, async cancel() { result = null; }, dispose() { result = null; }
  });
}
