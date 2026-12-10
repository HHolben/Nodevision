// Nodevision/scripts/fake-audio-zero-probe.mjs
// Summarize exact-zero runs in generated fake worklet input, without retaining samples.
(() => {
  const descriptor = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  if (!descriptor?.set) throw Error('MessagePort diagnostic hook unavailable');
  const probe = window.__nvZeroProbe = { runs: [[], []], current: [null, null] };
  Object.defineProperty(MessagePort.prototype, 'onmessage', { ...descriptor, set(fn) {
    return descriptor.set.call(this, typeof fn !== 'function' ? fn : function(event) {
      const batch = event.data;
      if (event.currentTarget !== window.__nvParallelPort && batch?.type === 'batch' && batch.channels?.length === 2) {
        for (let channel = 0; channel < 2; channel++) for (let i = 0; i < batch.channels[channel].length; i++) {
          const frame = batch.startFrame + i, value = batch.channels[channel][i];
          if (value === 0) {
            if (!probe.current[channel]) probe.current[channel] = { startFrame: frame, length: 0 };
            probe.current[channel].length++;
          } else if (probe.current[channel]) {
            const run = probe.current[channel]; probe.current[channel] = null;
            if (run.length >= 16 && probe.runs[channel].length < 12) {
              probe.runs[channel].push(run);
              if (window.__nvTraceMarkers) console.timeStamp(`nv-fake-zero-end-${channel}-${frame}`);
            }
          }
        }
      }
      return fn.call(this, event);
    });
  } });
})();
