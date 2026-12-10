// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophoneGraphWarmup.mjs
// This module waits for an explicitly reviewed capture warmup and supports immediate cancellation.
export const MICROPHONE_WARMUP_MS = 100;
export function waitForMicrophoneWarmup(signal, durationMs) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Microphone acquisition cancelled')); return; }
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(new Error('Microphone acquisition cancelled')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, durationMs);
    signal.addEventListener('abort', abort, { once: true });
  });
}
