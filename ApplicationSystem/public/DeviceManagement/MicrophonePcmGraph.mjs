// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmGraph.mjs
// This module owns the browser media graph, rejects incompatible settings, and stops tracks immediately on abort.
import { microphoneCapabilities } from './MicrophoneCapabilities.mjs';

export async function startMicrophonePcmGraph({ config, signal, onBatch, onError, deviceId, audioProcessing, environment, update }) {
  const media = environment.navigator?.mediaDevices, Context = environment.AudioContext, WorkletNode = environment.AudioWorkletNode;
  if (environment.isSecureContext === false || typeof media?.getUserMedia !== 'function' || typeof Context !== 'function' || typeof WorkletNode !== 'function') {
    update({ state: 'failed', cleanup: 'not-started' }); throw new Error('Microphone AudioWorklet acquisition is unavailable');
  }
  let stream, context, source, node, stopped = false, active = false, reportedChannels = false, trackStopFailed = false, closePromise = Promise.resolve();
  const stopTracks = value => { for (const track of value?.getTracks?.() || []) { try { track.stop(); if (track.readyState === 'live') trackStopFailed = true; } catch { trackStopFailed = true; } } };
  const cleanupResult = value => update({ cleanup: trackStopFailed ? 'track-stop-failed' : value });
  function stop() {
    if (stopped) return closePromise.then(() => { if (trackStopFailed) throw Object.assign(new Error('Microphone track stop failed'), { cleanupFailed: true }); });
    stopped = true; active = false; signal.removeEventListener('abort', onAbort);
    for (const track of stream?.getTracks?.() || []) track.removeEventListener?.('ended', ended);
    try { node?.port?.postMessage({ type: 'stop' }); } catch { /* Track release remains independent of the worklet. */ }
    if (node?.port) { node.port.onmessage = null; node.port.close?.(); }
    try { source?.disconnect(); } catch { /* Continue cleanup. */ }
    try { node?.disconnect(); } catch { /* Continue cleanup. */ }
    update({ state: 'stopped', cleanup: 'releasing' }); stopTracks(stream);
    if (context) {
      context.onstatechange = null;
      try { closePromise = Promise.resolve(context.close()).then(() => cleanupResult('released'), () => { cleanupResult('context-close-failed'); throw Object.assign(new Error('Microphone audio context close failed'), { cleanupFailed: true }); }); }
      catch { cleanupResult('context-close-failed'); closePromise = Promise.reject(Object.assign(new Error('Microphone audio context close failed'), { cleanupFailed: true })); }
    } else if (!context && stream) cleanupResult('released');
    return closePromise.then(() => { if (trackStopFailed) throw Object.assign(new Error('Microphone track stop failed'), { cleanupFailed: true }); });
  }
  function onAbort() { stop().catch(() => {}); }
  function ended() { if (!stopped) onError(new Error('Microphone track ended')); }
  function ensureActive() { if (stopped || signal.aborted) throw new Error('Microphone acquisition cancelled'); }
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    ensureActive();
    const audio = { deviceId: { exact: deviceId }, channelCount: { exact: config.channelIds.length }, sampleRate: { ideal: config.sampleRate },
      echoCancellation: { ideal: audioProcessing.echoCancellation }, noiseSuppression: { ideal: audioProcessing.noiseSuppression }, autoGainControl: { ideal: audioProcessing.autoGainControl } };
    const acquired = await media.getUserMedia({ audio, video: false });
    if (stopped || signal.aborted) { stopTracks(acquired); cleanupResult('released'); throw new Error('Microphone acquisition cancelled'); }
    stream = acquired;
    const tracks = stream.getAudioTracks?.() || [];
    if (tracks.length !== 1 || stream.getTracks().length !== 1 || tracks[0].readyState === 'ended') throw new Error('Microphone stream must contain one live audio track');
    const settings = tracks[0].getSettings?.() || {};
    update({ mediaSettings: Object.freeze({ ...settings }) });
    if (settings.deviceId !== deviceId) throw new Error('Actual microphone endpoint does not match the reviewed selection');
    update({ mediaCapabilities: microphoneCapabilities(tracks[0]) });
    if (settings.channelCount !== config.channelIds.length) throw new Error(`Requested ${config.channelIds.length} microphone channel(s); browser reported ${settings.channelCount ?? 'unknown'}. Select an explicitly compatible configuration.`);
    for (const [key, requested] of Object.entries(audioProcessing)) {
      if (settings[key] !== undefined && settings[key] !== requested) throw new Error(`Microphone processing setting ${key} differs from the reviewed configuration`);
    }
    tracks[0].addEventListener?.('ended', ended);
    context = new Context({ sampleRate: config.sampleRate });
    if (!context.audioWorklet?.addModule || context.sampleRate !== config.sampleRate) throw new Error('Actual AudioContext sample rate is incompatible with acquisition');
    if (context.state === 'running') { await context.suspend(); ensureActive(); }
    if (context.state !== 'suspended') throw new Error('AudioContext could not be prepared for acquisition');
    update({ mediaSettings: Object.freeze({ ...settings }), contextSampleRate: context.sampleRate });
    await context.audioWorklet.addModule(new URL('./MicrophonePcmWorklet.js', import.meta.url).href); ensureActive();
    source = context.createMediaStreamSource(stream);
    node = new WorkletNode(context, 'nodevision-microphone-pcm', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: config.channelIds.length, channelCountMode: 'explicit', channelInterpretation: 'discrete', processorOptions: { channels: config.channelIds.length, maxFrames: config.maxFrames } });
    node.port.onmessage = event => {
      if (!active || stopped || signal.aborted) return;
      const data = event.data;
      if (data?.type === 'error') { onError(new Error(data.message || 'Microphone processor failed')); return; }
      if (data?.type !== 'batch') { onError(new Error('Invalid microphone processor message')); return; }
      if (!reportedChannels && Array.isArray(data.channels) && data.channels.length === config.channelIds.length) { reportedChannels = true; update({ workletChannels: data.channels.length }); }
      onBatch({ sequence: data.sequence, startFrame: data.startFrame, channels: data.channels, sampleRate: config.sampleRate, channelIds: config.channelIds, unit: config.unit, encoding: config.encoding });
    };
    node.onprocessorerror = () => { if (active && !stopped) onError(new Error('Microphone audio processor failed')); };
    active = true; source.connect(node); node.connect(context.destination);
    node.port.postMessage({ type: 'start' });
    await context.resume(); ensureActive();
    if (context.state !== 'running') throw new Error('AudioContext could not start; browser activation may be required');
    context.onstatechange = () => { if (active && !stopped && context.state !== 'running') onError(new Error('Microphone AudioContext stopped or was suspended')); };
    ensureActive(); update({ state: 'active', cleanup: 'not-started' });
    return { stop };
  } catch (error) {
    try { await stop(); } catch (cleanupError) { throw cleanupError; }
    if (!signal.aborted) update({ state: 'failed', error: String(error?.message || error) });
    throw error;
  }
}
