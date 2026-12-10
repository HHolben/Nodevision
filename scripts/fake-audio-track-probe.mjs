// Nodevision/scripts/fake-audio-track-probe.mjs
// This test-only browser expression summarizes generated track samples before the Web Audio sink.
(() => {
  const previous = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async options => {
    const stream = await previous(options);
    if (window.__calls !== 2) return stream;
    const original = stream.getAudioTracks()[0], clone = original.clone();
    const state = window.__nvDirectTrackProbe = { frames: 0, channels: null, sampleRate: null, zeroRuns: [], longestZeroRuns: [], timestampDeviationsOver2Us: 0, timestampDeviationsOver2Ms: 0, maxTimestampDeviationUs: 0, finished: false };
    let reader;
    try {
      reader = new MediaStreamTrackProcessor({ track: clone }).readable.getReader();
      (async () => {
        let previousEnd;
        try {
          for (;;) {
            const { value, done } = await reader.read(); if (done) break;
            try {
              if (state.channels === null) { state.channels = value.numberOfChannels; state.sampleRate = value.sampleRate; state.zeroRuns = Array(state.channels).fill(0); state.longestZeroRuns = Array(state.channels).fill(0); }
              if (value.numberOfChannels !== state.channels || value.sampleRate !== state.sampleRate) throw Error('Direct track format changed');
              if (previousEnd !== undefined) {
                const deviation = Math.abs(value.timestamp - previousEnd); state.maxTimestampDeviationUs = Math.max(state.maxTimestampDeviationUs, deviation);
                if (deviation > 2) state.timestampDeviationsOver2Us++; if (deviation > 2000) state.timestampDeviationsOver2Ms++;
              }
              previousEnd = value.timestamp + value.numberOfFrames * 1_000_000 / value.sampleRate;
              for (let channel = 0; channel < state.channels; channel++) {
                const samples = new Float32Array(value.allocationSize({ planeIndex: channel, format: 'f32-planar' }) / 4);
                value.copyTo(samples, { planeIndex: channel, format: 'f32-planar' });
                for (const sample of samples) { state.zeroRuns[channel] = sample === 0 ? state.zeroRuns[channel] + 1 : 0; state.longestZeroRuns[channel] = Math.max(state.longestZeroRuns[channel], state.zeroRuns[channel]); }
              }
              state.frames += value.numberOfFrames;
            } finally { value.close(); }
          }
        } catch (error) { state.error = String(error?.message || error); }
        finally { state.finished = true; clone.stop(); }
      })();
    } catch (error) { state.error = String(error?.message || error); state.finished = true; clone.stop(); }
    const stop = original.stop.bind(original);
    original.stop = () => { stop(); clone.stop(); reader?.cancel().catch(() => {}); };
    return stream;
  };
})();
