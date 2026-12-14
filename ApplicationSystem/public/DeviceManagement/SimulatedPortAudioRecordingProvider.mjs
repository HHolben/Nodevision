// Nodevision/ApplicationSystem/public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs
// This module provides hardware-free PortAudio acquisition for integration tests.
// DMS provider for the shared PortAudio adapter with a strictly in-memory worker.
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from './AuthorizedRecordingCatalog.mjs';
import { registerPortAudioCapture } from './PortAudioTrustedCapture.mjs';
import { spawnSimulatedPortAudio } from './SimulatedPortAudioWorker.mjs';

export function createSimulatedPortAudioRecordingProvider() {
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin;
  const selection = { index: 0, name: 'Simulated PortAudio microphone (DMS)', host_api: 'Synthetic worker', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 48000 };
  const enrollment = registerPortAudioCapture(service.trusted, selection, 2, { origin: 'simulated', spawnProcess: spawnSimulatedPortAudio });
  const owner = admin.createSession('Simulated WAV microphone'), principal = admin.createPrincipal(owner, 'WAV editor');
  const consumer = service.trusted.createBoundConsumer(principal, 'engineering.portaudio.capture');
  admin.decide(consumer.requestInventory(), 'granted'); const catalog = createAuthorizedRecordingCatalog(consumer);
  function createProvider() {
    return Object.freeze({
      prepare({ settings, frames, onUpdate, onSamples }) {
        const acquisitionPrincipal = admin.createPrincipal(owner, 'Simulated microphone acquisition'); let review;
        try { review = enrollment.prepareReview({ principal: acquisitionPrincipal, sampleRate: settings.sampleRate, frames, channelIds: settings.channelIds, onUpdate, onSamples }); }
        catch (error) { admin.disposePrincipal(acquisitionPrincipal); throw error; }
        let disposed = false;
        return Object.freeze({ get state() { return review.state; }, description: review.description, decide: decision => review.decide(decision), revoke: () => review.revoke(),
          dispose() { if (disposed) return; disposed = true; review.dispose(); admin.disposePrincipal(acquisitionPrincipal); } });
      },
      captureMetadata(session, settings) { return { version: 1, kind: 'nodevision.microphone-wav-acquisition',
        acquisition: { source: selection.name, backend: selection.host_api, sampleRate: settings.sampleRate, channels: settings.channels,
          frames: session.frames, origin: 'simulated', continuity: 'Synthetic worker; no physical audio was captured.' },
        note: 'Simulated acquisition metadata is not authenticated.' }; }
    });
  }
  return Object.freeze({ catalog, createProvider,
    configure(settings, selected) {
      const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId);
      if (!choice || ![1, 2].includes(selected.channels.length) || selected.channels.some((channel, index) => channel !== index)) throw Error('Select the first microphone channel or both channels in order.');
      return { ...settings, channels: selected.channels.length, channelIds: enrollment.channelIds.slice(0, selected.channels.length), unit: 'normalized' };
    },
    dispose() { catalog.dispose(); enrollment.dispose(); service.dispose(); }
  });
}
