// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalTiming.mjs
// Monotonic wall-clock safeguards are independent of the exact sample-frame limit.

export function createSampledSignalTiming({ sampleRate, maxFrames, now = () => performance.now() }) {
  const startupMs = 60000, inactivityMs = 5000, deliveryAllowanceMs = 2000;
  const began = now(), durationMs = maxFrames / sampleRate * 1000;
  let first, last, adapterReady = false;
  return Object.freeze({
    ready() { adapterReady = true; },
    batch() { const time = now(); if (first === undefined) first = time; last = time; },
    expired() {
      const time = now();
      if ((!adapterReady || first === undefined) && time - began > startupMs) return 'Acquisition startup timed out';
      if (first !== undefined && time - first > durationMs + deliveryAllowanceMs) return 'Acquisition wall-clock deadline reached';
      if (last !== undefined && time - last > inactivityMs) return 'Acquisition sample delivery stalled';
      return null;
    }
  });
}
