// Trusted surface coordinator; it does not expose a device API to the ordinary workspace.
import { createRecordingController } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { createPortAudioPresenceMonitor } from './PortAudioPresenceMonitor.mjs';

export function createPortAudioRecordingControls({ enrollment, principal, document, enumerate, verifyBusyInput, preview, onChange = () => {}, spawnProcess, intervalMs, timeoutMs } = {}) {
  if (!enrollment || !principal || !document || !preview || typeof preview.start !== 'function' || typeof preview.append !== 'function' || typeof preview.clear !== 'function') throw TypeError('Trusted recording controls require a selected endpoint and preview');
  const monitor = createPortAudioPresenceMonitor({ enrollment, enumerate, ...(verifyBusyInput ? { verifyBusyInput: candidate => controller?.state === 'recording' && verifyBusyInput(candidate) } : {}), ...(intervalMs !== undefined ? { intervalMs } : {}), ...(timeoutMs !== undefined ? { timeoutMs } : {}), onObservation: observation => { try { onChange({ event: 'verification', ...observation }); } catch {} } });
  let review, approved, settings, previewToken, reviewRevision, disposed = false, invalid = false, busy = false, cleanupStatus = 'not-started', generation = 0;
  let controller, forwardUpdate = () => {};
  const notify = value => { try { onChange(value); } catch { /* UI observers do not own the acquisition. */ } };
  const cancelInvalidated = detail => {
    if (disposed || invalid) return;
    invalid = true; generation++; monitor.stop(); preview.clear(); review?.revoke();
    const pending = controller?.cancel();
    Promise.resolve(pending).then(() => notify({ state: 'invalidated', reason: `${detail || 'Input changed or became unavailable'}. ${['adapter-stop-failed', 'timed-out'].includes(cleanupStatus) ? 'Device cleanup is unconfirmed.' : 'Pending samples were discarded.'}`, cleanupStatus }),
      () => notify({ state: 'invalidated', reason: `${detail || 'Input changed'}. Device cleanup is unconfirmed.`, cleanupStatus: 'adapter-stop-failed' }));
  };
  const unsubscribe = enrollment.subscribeInvalidation(cancelInvalidated);
  controller = createRecordingController(document, { sourceLabel: 'PortAudio recording',
    createSession(options) { if (!approved) throw Error('Explicit acquisition approval required'); forwardUpdate = options.onUpdate; const current = approved; approved = null; return current; },
    onChange(update) { cleanupStatus = update.cleanupStatus; notify(update); } });
  const active = () => { if (disposed || invalid) throw Error('Recording endpoint is no longer current'); };
  async function discard() { if (disposed) return; generation++; review?.revoke(); await controller.cancel(); review?.dispose(); review = null; settings = null; preview.clear(); monitor.stop(); }
  return Object.freeze({
    get state() { return invalid ? 'invalidated' : controller.state; }, get cleanupStatus() { return cleanupStatus; },
    async prepare(input) {
      active(); if (busy || review || controller.state !== 'idle') throw Error('Finish the current recording first');
      busy = true; const token = ++generation, revision = document.revision;
      try {
        await monitor.check(); active();
        if (generation !== token || document.revision !== revision) throw Error('Recording document changed during endpoint refresh');
        const { sampleRate, duration, channels, destination, mode, startFrame, channelMix = 'none' } = input || {}, frames = Math.round(sampleRate * duration);
        const format = document.format;
        if (channels !== enrollment.channelIds.length || !Number.isSafeInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000 || !Number.isFinite(duration) || duration <= 0 || duration > 30 || !Number.isSafeInteger(frames) || frames < 1 || frames * channels > 4000000 ||
            !['none', 'stereo-average', 'stereo-left', 'stereo-right'].includes(channelMix) || (channelMix !== 'none' && channels !== 2) ||
            !Number.isSafeInteger(destination) || destination < 0 || destination + (channelMix === 'none' ? channels : 1) > format.channels || !['append', 'overwrite'].includes(mode) || !Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > format.frames || sampleRate / format.sampleRate > 16 || sampleRate / format.sampleRate < 1 / 16) throw Error('Unsupported PortAudio recording configuration');
        settings = Object.freeze({ sampleRate, duration, channels, destination, mode, startFrame, channelMix });
        reviewRevision = revision;
        previewToken = preview.start({ channels, sampleRate, maxFrames: frames });
        review = enrollment.prepareReview({ principal, sampleRate, frames, ...(spawnProcess ? { spawnProcess } : {}),
          onUpdate: update => { if (['faulted', 'cancelled', 'disposed'].includes(update.state)) preview.clear(previewToken); forwardUpdate(update); },
          onSamples: batch => preview.append(batch, previewToken) });
        monitor.start(); return review.description;
      } catch (error) { preview.clear(); settings = null; throw error; }
      finally { busy = false; }
    },
    async approve() {
      active(); if (busy || !review || review.state !== 'pending') throw Error('No acquisition is awaiting approval');
      busy = true; const token = generation;
      try { await monitor.check(); active(); if (token !== generation || document.revision !== reviewRevision) throw Error('Recording source or document changed during review'); approved = review.decide('approve'); await controller.start(settings); }
      catch (error) { approved = null; review?.dispose(); review = null; preview.clear(); monitor.stop(); throw error; }
      finally { busy = false; }
    },
    deny() { active(); if (!review || review.state !== 'pending') throw Error('No acquisition is awaiting review'); review.decide('deny'); review = null; settings = null; preview.clear(); monitor.stop(); },
    async stop() { active(); await controller.stop(); },
    discard, revoke: discard,
    preview() { active(); return controller.preview(); },
    async apply() {
      active(); if (busy || controller.state !== 'review') throw Error('No recording is ready to apply');
      busy = true; const token = generation;
      try {
        await monitor.check(); active();
        if (token !== generation || controller.state !== 'review' || cleanupStatus !== 'adapter-stop-completed') throw Error('Recording source or cleanup is not confirmed');
        const result = controller.apply(); review?.dispose(); review = null; settings = null; monitor.stop(); return result;
      } finally { busy = false; }
    },
    async dispose() {
      if (disposed) return; disposed = true; generation++; monitor.dispose(); unsubscribe(); review?.revoke();
      try { await controller.cancel(); if (['adapter-stop-failed', 'timed-out'].includes(cleanupStatus)) throw Error('Device cleanup is unconfirmed'); }
      finally { controller.dispose(); preview.clear(); }
    }
  });
}
