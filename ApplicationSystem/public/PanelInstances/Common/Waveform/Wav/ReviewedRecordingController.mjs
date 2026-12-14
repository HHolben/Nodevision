// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs
// This module coordinates reviewed acquisition with a WAV recording document.
// Coordinates a trusted DMS review and the ordinary WAV recording controller.
// The provider is supplied by trusted host code; this module does not discover or open devices.
import { createRecordingController } from './RecordingController.mjs';
import { convertScopeForWav } from './ScopeWavConversion.mjs';

export function createReviewedRecordingController(document, { provider, onChange = () => {}, onSamples = () => {}, onMetadata = () => {} } = {}) {
  if (!document || typeof provider?.prepare !== 'function') throw TypeError('A document and trusted recording provider are required.');
  let review, prepared, approved, acquisition, revision, disposed = false, preparing = false, generation = 0, verified = false, forward = () => {}, metadata;
  const controller = createRecordingController(document, { sourceLabel: 'Reviewed acquisition', onChange(update) {
    if (update.state === 'idle' && update.reason && review) clear();
    onChange(update);
  },
    createSession(options) {
      if (!approved) throw Error('Explicit acquisition approval is required.');
      const session = approved; approved = null; acquisition = session; forward = options.onUpdate;
      return Object.freeze({
        get state() { return session.state; }, get reason() { return session.reason; }, get cleanupStatus() { return session.cleanupStatus; },
        closed: session.closed, start: () => session.start(), stop: () => session.stop(), cancel: () => session.cancel(), dispose: () => session.dispose(),
        takeResult() {
          if (session.state !== 'completed' || session.cleanupStatus !== 'adapter-stop-completed') throw Error('Acquisition was incomplete or cleanup was not confirmed.');
          const result = session.takeResult();
          if (result.unit === 'normalized') { const details = provider.captureMetadata?.(session, prepared); if (details) { metadata = details; onMetadata(details); } return result; }
          if (result.unit !== 'V' || !prepared.timing || !Array.isArray(result.channels)) throw Error('Unsupported acquisition unit or timing.');
          const details = provider.captureMetadata?.(session) || {};
          const waves = result.channels.map((samples, i) => ({ samples, interval: prepared.timing.interval, origin: prepared.timing.origin,
            unit: 'V', channel: prepared.channelIds[i], metadata: details.calibration || {} }));
          const converted = convertScopeForWav(waves, { unitsPerFullScale: prepared.unitsPerFullScale, destinationRate: prepared.adoptSampleRate ? prepared.sampleRate : document.format.sampleRate,
            rateMode: prepared.rateMode, synchronization: waves.length > 1 ? details.synchronization : undefined });
          metadata = { ...converted.metadata, ...details }; onMetadata(metadata);
          return { ...converted.recording, frames: converted.recording.channels[0].length };
        }
      });
    }
  });
  const active = () => { if (disposed) throw Error('Recording controller is disposed.'); };
  const clear = () => { generation++; preparing = false; verified = false; review?.dispose(); review = null; prepared = null; approved = null; acquisition = null; metadata = null; forward = () => {}; };
  return Object.freeze({
    get state() { return preparing ? 'preparing' : review?.state === 'pending' ? 'awaiting-approval' : controller.state; },
    get frames() { return controller.frames; },
    get resultReleased() { return controller.state === 'review' && acquisition?.releasedForDocument === true && acquisition.authorizationCurrent === true; },
    prepare(settings) {
      active(); if (preparing || review || controller.state !== 'idle') throw Error('Finish the current acquisition first.');
      if (!settings || !Array.isArray(settings.channelIds) || settings.channelIds.length !== settings.channels || new Set(settings.channelIds).size !== settings.channels ||
          !Number.isSafeInteger(settings.sampleRate) || settings.sampleRate < 1 || !Number.isFinite(settings.duration) || settings.duration <= 0 ||
          !Number.isSafeInteger(Math.round(settings.sampleRate * settings.duration)) || Math.round(settings.sampleRate * settings.duration) < 1 ||
          Math.round(settings.sampleRate * settings.duration) * settings.channels > 4_000_000 ||
          !['normalized', 'V'].includes(settings.unit) || (settings.unit === 'V' && ((!settings.timing && provider.deferredConfiguration !== true) || (settings.timing && (!Number.isFinite(settings.timing.interval) || settings.timing.interval <= 0 || !Number.isFinite(settings.timing.origin))) || !Number.isFinite(settings.unitsPerFullScale) || settings.unitsPerFullScale <= 0 || !['preserve', 'resample'].includes(settings.rateMode)))) throw Error('Invalid reviewed acquisition settings.');
      if (settings.adoptSampleRate !== undefined && typeof settings.adoptSampleRate !== 'boolean') throw Error('Invalid WAV rate selection.');
      if (settings.adoptSampleRate && (document.format.frames !== 0 || settings.sampleRate * document.format.channels * 2 > 0xffffffff)) throw Error('Only an empty WAV can adopt a compatible acquisition sample rate.');
      if (settings.unit === 'normalized' && !settings.adoptSampleRate && settings.sampleRate !== document.format.sampleRate) throw Error('The microphone sample rate must match the WAV sample rate; implicit resampling is not supported.');
      revision = document.revision; prepared = Object.freeze({ ...settings, channelIds: Object.freeze([...settings.channelIds]), ...(settings.timing ? { timing: Object.freeze({ ...settings.timing }) } : {}) });
      try {
        const token = ++generation;
        const candidate = provider.prepare({ settings: prepared, frames: Math.round(prepared.sampleRate * prepared.duration),
          onUpdate: update => { if (!disposed && generation === token) forward(update); }, onSamples: batch => {
            if (disposed || generation !== token || !prepared) return;
            if (batch.unit === 'V') onSamples({ ...batch, unit: 'normalized', channels: batch.channels.map(channel => Float64Array.from(channel, value => value / prepared.unitsPerFullScale)) });
            else onSamples(batch);
          } });
        const accept = value => {
          if (disposed || generation !== token) { value?.dispose?.(); throw Error('Acquisition preparation was cancelled.'); }
          review = value; preparing = false;
          if (!review || review.state !== 'pending' || typeof review.decide !== 'function' || typeof review.dispose !== 'function' || !review.description) throw Error('Provider did not return a pending acquisition review.');
          if (prepared.unit === 'V' && !prepared.timing) {
            const timing = review.configuration?.timing;
            if (!timing || !Number.isFinite(timing.interval) || timing.interval <= 0 || !Number.isFinite(timing.origin) || Math.abs(prepared.sampleRate * timing.interval - 1) > Number.EPSILON) throw Error('Native acquisition did not provide valid reviewed waveform timing.');
            prepared = Object.freeze({ ...prepared, timing: Object.freeze({ interval: timing.interval, origin: timing.origin }) });
          }
          return review.description;
        };
        if (candidate && typeof candidate.then === 'function') {
          preparing = true;
          return Promise.resolve(candidate).then(accept).catch(error => { if (generation === token) clear(); throw error; });
        }
        return accept(candidate);
      } catch (error) { clear(); throw error; }
    },
    async approve() {
      active(); if (!review || review.state !== 'pending') throw Error('No acquisition is awaiting approval.');
      if (document.revision !== revision) { clear(); throw Error('The WAV changed during acquisition review.'); }
      try { approved = review.decide('approve'); if (!approved) throw Error('Acquisition approval failed.'); await controller.start(prepared); }
      catch (error) { clear(); throw error; }
    },
    deny() { active(); if (!review || review.state !== 'pending') throw Error('No acquisition is awaiting approval.'); try { return review.decide('deny'); } finally { clear(); } },
    stop() { active(); return controller.stop(); },
    async cancel() {
      active(); const wasPreparing = preparing; generation++;
      try {
        review?.revoke?.();
        if (wasPreparing && typeof provider.cancelPreparation === 'function') { onChange({ state: 'cancelling', reason: 'Discarding recording', frames: 0, cleanupStatus: 'pending' }); await provider.cancelPreparation(); }
      } finally { try { await controller.cancel(); } finally { clear(); } }
    },
    preview() { active(); if (acquisition?.authorizationCurrent !== true) throw Error('Acquisition authorization is no longer current.'); return controller.preview(); },
    verifyAuthorization() {
      active(); if (!acquisition?.requiresFreshAuthorization) return null;
      const owner = acquisition, token = generation, expectedRevision = revision; verified = false;
      return Promise.resolve(owner.verifyAuthorization()).then(() => { if (disposed || generation !== token || acquisition !== owner || controller.state !== 'review' || document.revision !== expectedRevision || owner.authorizationCurrent !== true) throw Error('The recording or its authorization changed before Apply.'); verified = true; });
    },
    apply() { active(); if (controller.state !== 'review') throw Error('No acquisition is ready to apply.'); if (acquisition?.authorizationCurrent !== true || (acquisition.requiresFreshAuthorization && !verified)) throw Error('Acquisition authorization is no longer current; discard this recording.'); verified = false; const edit = controller.apply(); clear(); return edit; },
    dispose() { if (disposed) return; disposed = true; generation++; preparing = false; review?.dispose(); controller.dispose(); review = null; prepared = null; approved = null; acquisition = null; }
  });
}
