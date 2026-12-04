// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs
// This module coordinates one sampled-signal acquisition and commits its reviewed result to its owning WAV document.

export function createRecordingController(document, { createSession, onChange = () => {}, sourceLabel = 'Recording' } = {}) {
  if (typeof createSession !== 'function') throw new TypeError('Recording session factory is required');
  let session, pending, generation = 0, disposed = false, state = 'idle', reason = '', frames = 0, initialRevision, recordingOptions, cleanupStatus = 'not-started';
  const cleanupNotice = () => ['adapter-stop-failed', 'timed-out'].includes(cleanupStatus) ? ` Device cleanup ${cleanupStatus}; the device may still be in use.` : '';
  const report = () => { try { onChange({ state, reason, frames, cleanupStatus }); } catch { /* Observers cannot change session ownership. */ } };
  const active = () => { if (disposed) throw new Error('Recording controller is disposed'); };
  async function collect(current, local) {
    await local.closed;
    if (disposed || generation !== current || session !== local) return;
    session = null; reason = local.reason || ''; cleanupStatus = local.cleanupStatus || 'not-started';
    if (local.state === 'completed' || local.state === 'faulted') {
      try { pending = local.takeResult(); } catch { pending = null; }
      state = pending?.frames ? 'review' : 'idle';
      if (local.state === 'faulted') reason = `Acquisition failed: ${reason}. Review the partial recording before applying.`;
    } else { pending = null; state = 'idle'; }
    reason += cleanupNotice(); report();
  }
  return Object.freeze({
    get state() { return state; }, get frames() { return frames; }, get hasPending() { return Boolean(pending); },
    async start(settings) {
      active(); if (state !== 'idle') throw new Error('Finish or discard the current recording first');
      const { sampleRate, duration, channels, destination, mode, startFrame, shape, frequency, amplitude } = settings || {};
      const f = document.format, maxFrames = Math.round(sampleRate * duration);
      if (!Number.isSafeInteger(sampleRate) || sampleRate < 1 || !Number.isFinite(duration) || duration <= 0 || !Number.isSafeInteger(maxFrames) || maxFrames < 1 ||
          !Number.isSafeInteger(channels) || channels < 1 || !Number.isSafeInteger(destination) || destination < 0 || destination + channels > f.channels ||
          !['append', 'overwrite'].includes(mode) || !Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > f.frames || maxFrames * channels > 4_000_000) throw new RangeError('Invalid recording settings or acquisition limit exceeded');
      if (sampleRate / f.sampleRate > 16 || sampleRate / f.sampleRate < 1 / 16) throw new RangeError('Sample-rate conversion ratio exceeds supported range');
      const projected = Math.round(maxFrames * f.sampleRate / sampleRate), finalFrames = Math.max(f.frames, (mode === 'append' ? f.frames : startFrame) + projected);
      if (!projected || projected * f.channels > 4_000_000 || finalFrames * f.channels * 2 + document.byteLength - f.frames * f.channels * 2 > 64 * 1024 * 1024) throw new RangeError('Recording exceeds the document or WAV size limit');
      initialRevision = document.revision; recordingOptions = { mode, startFrame, mapping: Array.from({ length: channels }, (_, i) => ({ source: i, destination: destination + i })) };
      frames = 0; reason = ''; cleanupStatus = 'not-started'; const current = ++generation;
      session = createSession({ ...settings, sampleRate, channels, frames: maxFrames, shape, frequency, amplitude,
        onUpdate(update) { if (generation === current && !disposed) { frames = update.frames; cleanupStatus = update.cleanupStatus || cleanupStatus; report(); } } });
      const local = session; state = 'recording'; report(); collect(current, local);
      await local.start();
    },
    async stop() { active(); if (session) await session.stop(); },
    async cancel() {
      active(); const current = ++generation; pending = null; const old = session; session = null; state = 'idle'; reason = 'Recording discarded'; frames = 0; report();
      await old?.cancel();
      if (!disposed && generation === current && old) { cleanupStatus = old.cleanupStatus || 'not-started'; reason = `Recording discarded.${cleanupNotice()}`; report(); }
    },
    apply() {
      active(); if (state !== 'review' || !pending) throw new Error('No recording is ready to apply');
      if (document.revision !== initialRevision) throw new Error('Document changed during recording; discard and record again');
      const edit = document.commit(pending, recordingOptions); pending = null; state = 'idle'; reason = `${sourceLabel} applied.${cleanupNotice()}`; report(); return edit;
    },
    dispose() { if (disposed) return; disposed = true; generation++; pending = null; session?.dispose(); session = null; state = 'disposed'; }
  });
}
