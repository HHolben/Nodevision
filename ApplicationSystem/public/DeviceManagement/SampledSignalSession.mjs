// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalSession.mjs
// This module owns one authorized bounded sampled-signal acquisition and releases its adapter after completion, cancellation, invalidation, or failure.

import { createSampledSignalBuffer } from './SampledSignalBuffer.mjs';
import { validateSampleBatch } from './SampledSignalContract.mjs';
import { createSampledSignalTiming } from './SampledSignalTiming.mjs';

export function createSampledSignalSession({ config, adapter, authorize, current, watch, release, onUpdate = () => {}, onSamples, timingOptions = {}, schedule = setInterval, unschedule = clearInterval }) {
  let state = 'created', sequence = 0, handle, result, reason, cleanupStarted = false, closedResolve;
  let tickets = [], opening = false, released = false, timer, cleanupTimer, delivering = false, cleanupStatus = 'not-started', startupCleanupFailed = false;
  const abort = new AbortController(), buffer = createSampledSignalBuffer({ ...config, maxValues: config.maxFrames * config.channelIds.length });
  const closed = new Promise(resolve => { closedResolve = resolve; });
  const notify = () => { try { onUpdate({ state, frames: buffer.frames, reason, cleanupStatus }); } catch { /* Consumer failures do not affect resource cleanup. */ } };
  const terminal = () => ['completed', 'cancelled', 'faulted', 'disposed'].includes(state);
  const valid = () => tickets.length > 0 && tickets.every(current);
  let unwatch = () => {}, timing;
  function finishRelease() { if (released) return; released = true; clearTimeout(cleanupTimer); unwatch(); release(); closedResolve(); }
  async function cleanup() {
    if (cleanupStarted || opening) return;
    cleanupStarted = true;
    if (startupCleanupFailed) { cleanupStatus = 'adapter-stop-failed'; clearTimeout(cleanupTimer); closedResolve(); notify(); return; }
    try { await handle?.stop?.(); cleanupStatus = 'adapter-stop-completed'; finishRelease(); }
    catch { cleanupStatus = 'adapter-stop-failed'; clearTimeout(cleanupTimer); closedResolve(); }
    notify();
  }
  function end(next, message, preserve) {
    if (terminal()) return;
    state = next; reason = message; unschedule(timer);
    if (preserve) result = buffer.finish(); else buffer.discard();
    cleanupStatus = 'pending';
    cleanupTimer = setTimeout(() => { cleanupStatus = 'timed-out'; notify(); closedResolve(); }, 1000);
    abort.abort(); notify();
    // Registry and permission listeners cannot perform reentrant mutations.
    queueMicrotask(cleanup);
  }
  function permitted() {
    if (valid()) return true;
    end('faulted', 'AUTHORIZATION_INVALIDATION: Authorization expired or was revoked', false); return false;
  }
  function onBatch(batch) {
    if (!['starting', 'active'].includes(state) || !permitted()) return;
    const expired = timing?.expired();
    if (expired) { end('faulted', expired, true); return; }
    if (delivering) { end('faulted', 'Reentrant sample batch', true); return; }
    delivering = true;
    try {
      const index = sequence, startFrame = buffer.frames;
      const channels = validateSampleBatch(batch, config, index, startFrame);
      const delivered = onSamples ? channels.map(channel => channel.slice()) : null;
      buffer.append({ channels, startFrame: batch.startFrame });
      timing.batch(); sequence++; notify();
      if (!terminal() && onSamples && permitted()) {
        try { onSamples({ sequence: index, startFrame, sampleRate: config.sampleRate, unit: config.unit, channelIds: [...config.channelIds], channels: delivered }); }
        catch { /* Consumer errors do not change the captured buffer or session lifetime. */ }
      }
      if (!terminal() && buffer.frames === config.maxFrames) end('completed', 'Acquisition capacity reached', true);
    } catch (error) { end('faulted', error.message, true); }
    finally { delivering = false; }
  }
  const callbacks = Object.freeze({ onBatch, onComplete() { if (!terminal() && permitted()) end('completed', 'Acquisition completed', true); },
    onError(error) { if (!terminal() && permitted()) end('faulted', String(error?.message || error || 'Adapter failure'), error?.discardSamples !== true); } });
  unwatch = watch(reason => { if (!terminal()) end('faulted', reason || 'Device or authorization became unavailable', false); });
  return Object.freeze({
    get state() { return state; }, get frames() { return buffer.frames; }, get reason() { return reason; }, get cleanupStatus() { return cleanupStatus; }, get authorizationCurrent() { return valid(); }, closed,
    async start() {
      if (state !== 'created') throw new Error('Acquisition session cannot be started in this state');
      try { tickets = authorize(); }
      catch { end('faulted', 'Acquisition authorization unavailable', false); throw new Error('Acquisition authorization unavailable'); }
      if (!valid()) { end('faulted', 'Acquisition authorization denied', false); throw new Error('Acquisition authorization denied'); }
      state = 'starting'; opening = true; notify();
      if (terminal() || !permitted()) { opening = false; await cleanup(); return state; }
      timing = createSampledSignalTiming({ sampleRate: config.sampleRate, maxFrames: config.maxFrames, ...('now' in timingOptions ? { now: timingOptions.now } : {}) });
      timer = schedule(() => {
        if (!permitted()) return;
        const expired = timing.expired();
        if (expired) end('faulted', expired, true);
      }, 50);
      try {
        const opened = await adapter.start({ config, signal: abort.signal, ...callbacks });
        if (!opened || typeof opened.stop !== 'function') throw new TypeError('Adapter must return a stoppable session');
        handle = opened;
        if (!terminal() && permitted()) { timing.ready(); state = 'active'; notify(); }
      } catch (error) { if (error?.cleanupFailed === true) startupCleanupFailed = true; if (!terminal()) end('faulted', String(error?.message || error), true); }
      finally { opening = false; if (terminal()) await cleanup(); }
      return state;
    },
    stop() { if (!terminal()) { if (state === 'created') end('cancelled', 'Stopped before start', false); else if (permitted()) end('completed', 'Stopped by consumer', true); } return closed; },
    cancel() { if (!terminal()) end('cancelled', 'Cancelled by consumer', false); return closed; },
    dispose() { if (!terminal()) end('disposed', 'Consumer disposed', false); else { result = undefined; } return closed; },
    takeResult() {
      if (!result || !valid()) throw new Error('Acquisition result unavailable or authorization invalid');
      const output = result; result = undefined; return output;
    }
  });
}
