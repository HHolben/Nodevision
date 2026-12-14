// Nodevision/ApplicationSystem/Instrumentation/native/NativePortAudioEnrollment.mjs
// This module binds a host-reviewed PortAudio observation to the existing DMS recording service.
import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createAuthorizedRecordingCatalog } from '../../public/DeviceManagement/AuthorizedRecordingCatalog.mjs';
import { registerPortAudioCapture } from '../../public/DeviceManagement/PortAudioTrustedCapture.mjs';
import { createPortAudioPresenceMonitor } from '../../../scripts/instrumentation/PortAudioPresenceMonitor.mjs';

// This factory is for trusted host code after a separate enrollment decision. It does
// not discover, authenticate a caller, grant acquisition, or start a worker.
export function createNativePortAudioEnrollment({ selection, enumerate, spawnProcess, workerPath, monitorFactory = createPortAudioPresenceMonitor } = {}) {
  if (typeof enumerate !== 'function' || typeof spawnProcess !== 'function' || typeof workerPath !== 'string' || !workerPath.startsWith('/') || typeof monitorFactory !== 'function') throw TypeError('Trusted enumeration, worker launcher and absolute worker path are required.');
  selection = Object.freeze({ index: selection?.index, name: selection?.name, host_api: selection?.host_api, max_input_channels: selection?.max_input_channels,
    max_output_channels: selection?.max_output_channels, default_sample_rate: selection?.default_sample_rate });
  const service = createApplicationDeviceService({}), admin = service.trusted.permissionAdmin;
  let enrollment, catalog;
  try {
    const channels = Math.min(selection?.max_input_channels || 0, 2);
    enrollment = registerPortAudioCapture(service.trusted, selection, channels, { spawnProcess, workerPath });
    const owner = admin.createSession('Native PortAudio enrollment'), principal = admin.createPrincipal(owner, 'Recording inventory');
    const consumer = service.trusted.createBoundConsumer(principal, 'engineering.portaudio.capture');
    admin.decide(consumer.requestInventory(), 'granted');
    catalog = createAuthorizedRecordingCatalog(consumer);
    let disposed = false;
    function createProvider() {
      if (disposed) throw Error('PortAudio enrollment is disposed.');
      const monitor = monitorFactory({ enrollment, enumerate });
      return Object.freeze({
        async verify() { await monitor.check(); monitor.start(); },
        prepare({ settings, frames, onUpdate, onSamples }) {
          if (disposed) throw Error('PortAudio enrollment is disposed.');
          const acquisitionPrincipal = admin.createPrincipal(owner, 'Reviewed PortAudio acquisition'); let review;
          try { review = enrollment.prepareReview({ principal: acquisitionPrincipal, sampleRate: settings.sampleRate, frames, channelIds: settings.channelIds, onUpdate, onSamples }); }
          catch (error) { monitor.dispose(); admin.disposePrincipal(acquisitionPrincipal); throw error; }
          let released = false;
          return Object.freeze({ get state() { return review.state; }, description: review.description,
            decide: decision => review.decide(decision), revoke: () => review.revoke(),
            dispose() { if (released) return; released = true; monitor.dispose(); review.dispose(); admin.disposePrincipal(acquisitionPrincipal); } });
        },
        captureMetadata(session, settings) { return { version: 1, kind: 'nodevision.microphone-wav-acquisition',
          acquisition: { source: selection.name, backend: selection.host_api, sampleRate: settings.sampleRate, channels: settings.channels, frames: session.frames, origin: 'unknown' },
          note: 'PortAudio endpoint names and indices are not stable hardware identities.' }; }
      });
    }
    return Object.freeze({ catalog, createProvider,
      configure(settings, selected) {
        if (disposed) throw Error('PortAudio enrollment is disposed.');
        const choice = catalog.list().find(item => item.id === selected.source && item.instanceId === selected.instanceId && item.availability === 'available');
        if (!choice || !Array.isArray(selected.channels) || ![1, 2].includes(selected.channels.length) || selected.channels.some((channel, index) => channel !== index) || selected.channels.length > channels) throw Error('Select the first input channel or both input channels in order.');
        return { ...settings, channels: selected.channels.length, channelIds: enrollment.channelIds.slice(0, selected.channels.length), unit: 'normalized' };
      },
      reconcile(listing, options) { if (disposed) throw Error('PortAudio enrollment is disposed.'); return enrollment.reconcile(listing, options); },
      dispose() { if (disposed) return; disposed = true; catalog.dispose(); enrollment.dispose(); service.dispose(); }
    });
  } catch (error) { catalog?.dispose(); enrollment?.dispose(); service.dispose(); throw error; }
}
