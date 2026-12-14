// Nodevision/ApplicationSystem/public/DeviceManagement/BrowserMicrophoneProvider.mjs
// This module adapts an already enrolled browser microphone to reviewed sampled-signal acquisition.

// The caller must own a trusted media service and an isolated authorization UI.
// Constructing this provider does not grant browser or acquisition permission.
export async function createBrowserMicrophoneProvider({ service, principal, runtimeId, channels }) {
  if (!service?.trusted || !principal || typeof runtimeId !== 'string' || ![1, 2].includes(channels)) throw TypeError('An enrolled microphone and channel count are required.');
  const channelIds = service.trusted.configureMicrophone(principal, runtimeId, channels);
  const binding = await service.trusted.bindMicrophone(runtimeId);
  let disposed = false;
  const active = () => { if (disposed || !binding.valid) throw Error('The selected microphone is no longer available.'); };
  return Object.freeze({
    get valid() { return !disposed && binding.valid; },
    subscribeInvalidation(listener) { active(); return binding.subscribeInvalidation(listener); },
    configure(settings, selected) {
      active();
      if (selected?.source !== runtimeId || !Array.isArray(selected.channels) || !selected.channels.length || selected.channels.length > channels || selected.channels.some((index, position) => index !== position)) throw Error('Select the first microphone channel or both channels in order.');
      return { ...settings, channels: selected.channels.length, channelIds: channelIds.slice(0, selected.channels.length), unit: 'normalized' };
    },
    createProvider() {
      active(); let adapter;
      return Object.freeze({
        prepare({ settings, frames, onUpdate, onSamples }) {
          active();
          if (!Number.isSafeInteger(frames) || frames < 1 || !Array.isArray(settings.channelIds) || !settings.channelIds.length || settings.channelIds.some((id, index) => id !== channelIds[index])) throw Error('Invalid microphone channels or frame limit.');
          adapter = binding.createAdapter({ channelIds: settings.channelIds });
          return service.trusted.prepareAcquisitionReview({ principal, runtimeId, adapter, onUpdate, onSamples,
            configuration: { sampleRate: settings.sampleRate, channelIds: settings.channelIds, unit: 'normalized', mode: 'finite', maxFrames: frames, encoding: 'float32' } });
        },
        captureMetadata(session) {
          const report = adapter?.status || {}, track = report.mediaSettings || {};
          return { version: 1, kind: 'nodevision.microphone-wav-acquisition', acquisition: { source: binding.selection.label,
            contextSampleRate: report.contextSampleRate ?? null, trackSampleRate: track.sampleRate ?? null,
            channels: report.workletChannels ?? null, frames: session.frames, origin: 'browser' }, note: 'Browser-reported settings are not independently authenticated.' };
        }
      });
    },
    dispose() { if (disposed) return; disposed = true; binding.dispose(); }
  });
}
