// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs
// This module coordinates one sampled-signal acquisition and commits its reviewed result to its owning WAV document.
import { mixStereoToMono, selectStereoChannel } from './RecordingChannelMix.mjs';
import { encodeWav } from './EncodeWav.mjs';

export function createRecordingController(document, { createSession, onChange = () => {}, sourceLabel = 'Recording' } = {}) {
  if (typeof createSession !== 'function') throw new TypeError('Recording session factory is required');
  let session, pending, generation = 0, disposed = false, state = 'idle', reason = '', frames = 0, initialRevision, recordingOptions, channelMix, cleanupStatus = 'not-started';
  const cleanupNotice = () => ['adapter-stop-failed', 'timed-out'].includes(cleanupStatus) ? ` Device cleanup ${cleanupStatus}; the device may still be in use.` : '';
  const report = () => { try { onChange({ state, reason, frames, cleanupStatus }); } catch { /* Observers cannot change session ownership. */ } };
  const active = () => { if (disposed) throw new Error('Recording controller is disposed'); };
  const convert = value => channelMix === 'stereo-average' ? mixStereoToMono(value) : channelMix === 'stereo-left' ? selectStereoChannel(value, 0) : channelMix === 'stereo-right' ? selectStereoChannel(value, 1) : value;
  async function collect(current, local) {
    await local.closed;
    if (disposed || generation !== current || session !== local) return;
    session = null; reason = local.reason || ''; cleanupStatus = local.cleanupStatus || 'not-started';
    if (local.state === 'completed' || local.state === 'faulted') {
      try { pending = local.takeResult(); } catch (error) { pending = null; reason = `${reason ? `${reason}. ` : ''}Acquisition result unavailable: ${error?.message || error}`; }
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
      const f = document.format, maxFrames = Math.round(sampleRate * duration), mix = settings?.channelMix || 'none', outputChannels = mix === 'none' ? channels : 1;
      if (!Number.isSafeInteger(sampleRate) || sampleRate < 1 || !Number.isFinite(duration) || duration <= 0 || !Number.isSafeInteger(maxFrames) || maxFrames < 1 ||
          !Number.isSafeInteger(channels) || channels < 1 || !['none', 'stereo-average', 'stereo-left', 'stereo-right'].includes(mix) || (mix !== 'none' && channels !== 2) || !Number.isSafeInteger(destination) || destination < 0 || destination + outputChannels > f.channels ||
          !['append', 'overwrite'].includes(mode) || !Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > f.frames || maxFrames * channels > 4_000_000) throw new RangeError('Invalid recording settings or acquisition limit exceeded');
      const adoptSampleRate = settings.adoptSampleRate === true;
      if (adoptSampleRate && (f.frames !== 0 || sampleRate * f.channels * 2 > 0xffffffff)) throw new RangeError('Only an empty WAV can adopt a compatible acquisition sample rate');
      const destinationRate = adoptSampleRate ? sampleRate : f.sampleRate;
      if (sampleRate / destinationRate > 16 || sampleRate / destinationRate < 1 / 16) throw new RangeError('Sample-rate conversion ratio exceeds supported range');
      const projected = Math.round(maxFrames * destinationRate / sampleRate), finalFrames = Math.max(f.frames, (mode === 'append' ? f.frames : startFrame) + projected);
      if (!projected || projected * f.channels > 4_000_000 || finalFrames * f.channels * 2 + document.byteLength - f.frames * f.channels * 2 > 64 * 1024 * 1024) throw new RangeError('Recording exceeds the document or WAV size limit');
      initialRevision = document.revision; channelMix = mix; recordingOptions = { mode, startFrame, adoptSampleRate, mapping: Array.from({ length: outputChannels }, (_, i) => ({ source: i, destination: destination + i })) };
      frames = 0; reason = ''; cleanupStatus = 'not-started'; const current = ++generation;
      session = createSession({ ...settings, sampleRate, channels, frames: maxFrames, shape, frequency, amplitude,
        onUpdate(update) { if (generation === current && !disposed) { frames = update.frames; reason = update.reason || ''; cleanupStatus = update.cleanupStatus || cleanupStatus; report(); } } });
      const local = session; state = 'recording'; report(); collect(current, local);
      await local.start();
    },
    async stop() { active(); if (session) await session.stop(); },
    async cancel() {
      active(); if (state === 'faulted') throw new Error('Device cleanup is unconfirmed; close this recording session.');
      const current = ++generation; pending = null; const old = session; session = null; state = 'cancelling'; reason = 'Discarding recording'; frames = 0; report();
      try { await old?.cancel(); }
      catch (error) { if (!disposed && generation === current) { state = 'faulted'; cleanupStatus = 'adapter-stop-failed'; reason = `Recording cleanup failed.${cleanupNotice()}`; report(); } throw error; }
      if (!disposed && generation === current) { cleanupStatus = old?.cleanupStatus || cleanupStatus; state = 'idle'; reason = `Recording discarded.${cleanupNotice()}`; report(); }
    },
    preview() {
      active(); if (state !== 'review' || !pending) throw new Error('No recording is ready to review');
      if (document.revision !== initialRevision) throw new Error('Document changed during recording; discard and record again');
      const result = convert(pending);
      if (result.unit !== 'normalized') throw new Error('Playback requires normalized recording samples');
      for (const channel of result.channels) for (const sample of channel) if (!Number.isFinite(sample) || Math.abs(sample) > 1) throw new RangeError('Recording would clip; adjust amplitude mapping');
      return encodeWav(result);
    },
    apply() {
      active(); if (state !== 'review' || !pending) throw new Error('No recording is ready to apply');
      if (document.revision !== initialRevision) throw new Error('Document changed during recording; discard and record again');
      const edit = document.commit(convert(pending), recordingOptions); pending = null; state = 'idle'; reason = `${sourceLabel} applied.${cleanupNotice()}`; report(); return edit;
    },
    dispose() { if (disposed) return; disposed = true; generation++; pending = null; session?.dispose(); session = null; state = 'disposed'; }
  });
}
