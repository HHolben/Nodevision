// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmGraph.mjs
// This module owns the browser media graph, rejects incompatible settings, and stops tracks immediately on abort.
import { microphoneCapabilities } from './MicrophoneCapabilities.mjs';
import { MICROPHONE_WARMUP_MS, waitForMicrophoneWarmup } from './MicrophoneGraphWarmup.mjs';

// The channel probe and acquisition must request the same browser processing
// settings; the WAV sample rate is not yet known during microphone selection.
export function microphoneAudioConstraints({ deviceId, channelCount, audioProcessing, sampleRate }) {
  return { deviceId: { exact: deviceId }, channelCount: { exact: channelCount },
    ...(sampleRate === undefined ? {} : { sampleRate: { ideal: sampleRate } }),
    echoCancellation: { ideal: audioProcessing.echoCancellation }, noiseSuppression: { ideal: audioProcessing.noiseSuppression }, autoGainControl: { ideal: audioProcessing.autoGainControl } };
}

export async function startMicrophonePcmGraph({ config, signal, onBatch, onError, deviceId, audioProcessing, graphMode = 'standard', environment, update }) {
  const media = environment.navigator?.mediaDevices, Context = environment.AudioContext, WorkletNode = environment.AudioWorkletNode;
  if (environment.isSecureContext === false || typeof media?.getUserMedia !== 'function' || typeof Context !== 'function' || typeof WorkletNode !== 'function') {
    update({ state: 'failed', cleanup: 'not-started' }); throw new Error('Microphone AudioWorklet acquisition is unavailable');
  }
  if (!['standard', 'silent-warmup'].includes(graphMode)) throw new TypeError('Invalid microphone graph mode');
  let stream, context, source, node, stopped = false, active = false, reportedChannels = false, trackStopFailed = false, graphCleanupFailed = false, knownTracks = [], closePromise = Promise.resolve();
  const tracksOf = value => {
    if (!value) return [];
    try { const tracks = value.getTracks(); if (!Array.isArray(tracks)) throw Error('Invalid media track list'); return tracks; }
    catch { trackStopFailed = true; return knownTracks; }
  };
  const stopTracks = (value, tracks = tracksOf(value)) => { for (const track of tracks) { try { track.stop(); if (track.readyState !== 'ended') trackStopFailed = true; } catch { trackStopFailed = true; } } };
  const cleanupResult = value => update({ cleanup: trackStopFailed ? 'track-stop-failed' : graphCleanupFailed ? 'graph-close-failed' : value });
  const checkCleanup = () => { if (trackStopFailed || graphCleanupFailed) throw Object.assign(new Error(trackStopFailed ? 'Microphone track stop failed' : 'Microphone graph cleanup failed'), { cleanupFailed: true }); };
  function stop() {
    if (stopped) return closePromise.then(checkCleanup);
    stopped = true; active = false; signal.removeEventListener('abort', onAbort);
    const tracks = tracksOf(stream);
    for (const track of tracks) { try { track.removeEventListener?.('ended', ended); } catch { /* Track stopping must still be attempted. */ } }
    try { node?.port?.postMessage({ type: 'stop' }); } catch { /* Track release remains independent of the worklet. */ }
    try { if (node?.port) { node.port.onmessage = null; node.port.close?.(); } } catch { graphCleanupFailed = true; }
    try { source?.disconnect(); } catch { /* Continue cleanup. */ }
    try { node?.disconnect(); } catch { /* Continue cleanup. */ }
    update({ state: 'stopped', cleanup: 'releasing' }); stopTracks(stream, tracks);
    if (context) {
      try { context.onstatechange = null; } catch { graphCleanupFailed = true; }
      try { closePromise = Promise.resolve(context.close()).then(() => cleanupResult('released'), () => { cleanupResult('context-close-failed'); throw Object.assign(new Error('Microphone audio context close failed'), { cleanupFailed: true }); }); }
      catch { cleanupResult('context-close-failed'); closePromise = Promise.reject(Object.assign(new Error('Microphone audio context close failed'), { cleanupFailed: true })); }
    } else if (!context && stream) cleanupResult('released');
    return closePromise.then(checkCleanup);
  }
  function onAbort() { stop().catch(() => {}); }
  function ended() { if (!stopped) onError(new Error('Microphone track ended')); }
  function ensureActive() { if (stopped || signal.aborted) throw new Error('Microphone acquisition cancelled'); }
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    ensureActive();
    const audio = microphoneAudioConstraints({ deviceId, channelCount: config.channelIds.length, sampleRate: config.sampleRate, audioProcessing });
    const acquired = await media.getUserMedia({ audio, video: false });
    if (stopped || signal.aborted) { stopTracks(acquired); cleanupResult('released'); throw new Error('Microphone acquisition cancelled'); }
    stream = acquired;
    const tracks = stream.getAudioTracks?.() || [], allTracks = stream.getTracks();
    if (Array.isArray(allTracks)) knownTracks = [...allTracks];
    if (tracks.length !== 1 || !Array.isArray(allTracks) || allTracks.length !== 1 || allTracks[0] !== tracks[0] || tracks[0].readyState !== 'live') throw new Error('Microphone stream must contain one live audio track');
    const settings = tracks[0].getSettings?.() || {};
    update({ mediaSettings: Object.freeze({ ...settings }) });
    if (settings.deviceId !== deviceId) throw new Error('Actual microphone endpoint does not match the reviewed selection');
    update({ mediaCapabilities: microphoneCapabilities(tracks[0]) });
    if (settings.channelCount !== config.channelIds.length) throw new Error(`Requested ${config.channelIds.length} microphone channel(s); browser reported ${settings.channelCount ?? 'unknown'}. Select an explicitly compatible configuration.`);
    for (const [key, requested] of Object.entries(audioProcessing)) {
      if (settings[key] !== undefined && settings[key] !== requested) throw new Error(`Microphone processing setting ${key} differs from the reviewed configuration`);
    }
    tracks[0].addEventListener?.('ended', ended);
    context = new Context({ sampleRate: config.sampleRate, ...(graphMode === 'silent-warmup' ? { sinkId: { type: 'none' } } : {}) });
    if (!context.audioWorklet?.addModule || context.sampleRate !== config.sampleRate) throw new Error('Actual AudioContext sample rate is incompatible with acquisition');
    if (graphMode === 'silent-warmup' && context.sinkId?.type !== 'none') throw new Error('This browser does not support the selected no-output audio sink');
    if (context.state === 'running') { await context.suspend(); ensureActive(); }
    if (context.state !== 'suspended') throw new Error('AudioContext could not be prepared for acquisition');
    update({ mediaSettings: Object.freeze({ ...settings }), contextSampleRate: context.sampleRate, graph: Object.freeze({ mode: graphMode, sink: graphMode === 'silent-warmup' ? 'none' : 'default', warmupMs: graphMode === 'silent-warmup' ? MICROPHONE_WARMUP_MS : 0 }) });
    await context.audioWorklet.addModule(new URL('./MicrophonePcmWorklet.js', import.meta.url).href); ensureActive();
    source = context.createMediaStreamSource(stream);
    // Preserve the source topology: an explicit node channel count would silently
    // upmix or truncate before the processor can validate the actual input.
    node = new WorkletNode(context, 'nodevision-microphone-pcm', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 32, channelCountMode: 'max', channelInterpretation: 'discrete', processorOptions: { channels: config.channelIds.length, maxFrames: config.maxFrames } });
    node.port.onmessage = event => {
      if (!active || stopped || signal.aborted) return;
      const data = event.data;
      if (data?.type === 'error') { if (Number.isSafeInteger(data.actualChannels) && data.actualChannels >= 0 && data.actualChannels <= 32) update({ workletChannels: data.actualChannels }); onError(new Error(data.message || 'Microphone processor failed')); return; }
      if (data?.type !== 'batch') { onError(new Error('Invalid microphone processor message')); return; }
      if (!reportedChannels && Array.isArray(data.channels) && data.channels.length === config.channelIds.length) { reportedChannels = true; update({ workletChannels: data.channels.length }); }
      onBatch({ sequence: data.sequence, startFrame: data.startFrame, channels: data.channels, sampleRate: config.sampleRate, channelIds: config.channelIds, unit: config.unit, encoding: config.encoding });
    };
    node.onprocessorerror = () => { if (active && !stopped) onError(new Error('Microphone audio processor failed')); };
    active = true; source.connect(node); node.connect(context.destination);
    await context.resume(); ensureActive();
    if (context.state !== 'running') throw new Error('AudioContext could not start; browser activation may be required');
    context.onstatechange = () => { if (active && !stopped && context.state !== 'running') onError(new Error('Microphone AudioContext stopped or was suspended')); };
    if (graphMode === 'silent-warmup') { update({ state: 'warming' }); await waitForMicrophoneWarmup(signal, MICROPHONE_WARMUP_MS); ensureActive(); }
    node.port.postMessage({ type: 'start' });
    ensureActive(); update({ state: 'active', cleanup: 'not-started' });
    return { stop };
  } catch (error) {
    try { await stop(); } catch (cleanupError) { throw cleanupError; }
    if (!signal.aborted) update({ state: 'failed', error: String(error?.message || error) });
    throw error;
  }
}
