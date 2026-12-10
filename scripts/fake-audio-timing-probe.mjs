// Nodevision/scripts/fake-audio-timing-probe.mjs
// Summarize fake-input batch cadence and simultaneous zeros without retaining audio samples.
(() => {
  const descriptor = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  if (!descriptor?.set || !Number.isFinite(window.__nvCaptureRate)) throw Error('Fake audio timing probe is unavailable');
  const state = window.__nvTimingProbe = { batches: 0, frames: 0, sequenceErrors: 0, frameErrors: 0, maxArrivalGapMs: 0,
    maxGapBeyondAudioMs: 0, firstArrivalMs: null, lastArrivalMs: null, zeroFrames: [0, 0], simultaneousZeroFrames: 0,
    leftOnlyZeroFrames: 0, rightOnlyZeroFrames: 0, longestSimultaneousZeroRun: 0 };
  let previousFrame = 0, previousSequence = 0, previousLength = 0, currentRun = 0;
  Object.defineProperty(MessagePort.prototype, 'onmessage', { ...descriptor, set(fn) {
    return descriptor.set.call(this, typeof fn !== 'function' ? fn : function(event) {
      const batch = event.data;
      if (event.currentTarget !== window.__nvParallelPort && batch?.type === 'batch' && batch.channels?.length === 2) {
        const now = performance.now(), length = batch.channels[0].length;
        if (state.batches) {
          const gap = Math.max(0, now - state.lastArrivalMs);
          state.maxArrivalGapMs = Math.max(state.maxArrivalGapMs, gap);
          state.maxGapBeyondAudioMs = Math.max(state.maxGapBeyondAudioMs, gap - previousLength * 1000 / window.__nvCaptureRate);
        } else state.firstArrivalMs = now;
        if (batch.sequence !== previousSequence) state.sequenceErrors++;
        if (batch.startFrame !== previousFrame) state.frameErrors++;
        for (let i = 0; i < length; i++) {
          const left = batch.channels[0][i] === 0, right = batch.channels[1][i] === 0;
          if (left) state.zeroFrames[0]++; if (right) state.zeroFrames[1]++;
          if (left && right) { state.simultaneousZeroFrames++; currentRun++; state.longestSimultaneousZeroRun = Math.max(state.longestSimultaneousZeroRun, currentRun); }
          else { currentRun = 0; if (left) state.leftOnlyZeroFrames++; if (right) state.rightOnlyZeroFrames++; }
        }
        state.batches++; state.frames += length; state.lastArrivalMs = now;
        previousLength = length; previousFrame = batch.startFrame + length; previousSequence = batch.sequence + 1;
      }
      return fn.call(this, event);
    });
  } });
})();
