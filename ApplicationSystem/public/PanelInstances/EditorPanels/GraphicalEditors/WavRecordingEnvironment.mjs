// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingEnvironment.mjs
// This module supplies recording catalogs and trusted provider resolution to the WAV editor.
// Fixed ordinary-workspace recording environment. A trusted host may supply a different
// environment at editor construction; this default never exposes physical adapters.
import { simulatedRecordingCatalog, isBuiltInRecordingSource } from '/DeviceManagement/SimulatedRecordingSources.mjs';
import { createSimulatedTekRecordingProvider } from '/DeviceManagement/SimulatedTekRecordingProvider.mjs';
import { createSimulatedPortAudioRecordingProvider } from '/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createSimulatedRigolRecordingProvider } from '/DeviceManagement/SimulatedRigolRecordingProvider.mjs';
import { createSimulatedGeneratorRecordingProvider } from '/DeviceManagement/SimulatedGeneratorRecordingProvider.mjs';
import { createBrowserMicrophoneRecordingCatalog } from '/DeviceManagement/BrowserMicrophoneRecordingCatalog.mjs';
import { createHandoffRecordingCatalog } from '/DeviceManagement/HandoffRecordingCatalog.mjs';

export function createWavRecordingEnvironment({ usbDiscovery, nativeRecording, includeSimulations = false, mediaEnvironment = globalThis } = {}) {
  if (usbDiscovery && (typeof usbDiscovery.catalog?.list !== 'function' || typeof usbDiscovery.catalog?.subscribe !== 'function' || typeof usbDiscovery.refresh !== 'function')) throw TypeError('Invalid trusted USB discovery catalog.');
  if (nativeRecording && (typeof nativeRecording.catalog?.list !== 'function' || typeof nativeRecording.catalog?.subscribe !== 'function' || typeof nativeRecording.refresh !== 'function' || typeof nativeRecording.resolve !== 'function' || typeof nativeRecording.dispose !== 'function')) throw TypeError('Invalid trusted native recording catalog.');
  const tek = includeSimulations ? createSimulatedTekRecordingProvider() : null, microphone = includeSimulations ? createSimulatedPortAudioRecordingProvider() : null, rigol = includeSimulations ? createSimulatedRigolRecordingProvider() : null, generator = includeSimulations ? createSimulatedGeneratorRecordingProvider() : null;
  const media = createBrowserMicrophoneRecordingCatalog(mediaEnvironment);
  const handoff = nativeRecording ? null : createHandoffRecordingCatalog();
  const catalog = Object.freeze({ list: () => [...simulatedRecordingCatalog.list().filter(item => includeSimulations || item.id === 'generator'), ...(includeSimulations ? [...(nativeRecording ? [] : [...tek.catalog.list(), ...microphone.catalog.list()]), ...rigol.catalog.list(), ...generator.catalog.list()] : []), ...media.catalog.list(), ...(usbDiscovery?.catalog.list() || []), ...(nativeRecording?.catalog.list() || []), ...(handoff?.catalog.list() || [])],
    subscribe(listener) { const a = simulatedRecordingCatalog.subscribe(listener), b = tek?.catalog.subscribe(listener), c = microphone?.catalog.subscribe(listener), d = rigol?.catalog.subscribe(listener), e = generator?.catalog.subscribe(listener), f = usbDiscovery?.catalog.subscribe(listener), g = media.catalog.subscribe(listener), h = nativeRecording?.catalog.subscribe(listener), i = handoff?.catalog.subscribe(listener); return () => { a(); b?.(); c?.(); d?.(); e?.(); f?.(); g(); h?.(); i?.(); }; } });
  return Object.freeze({ catalog, usbEnrollmentAvailable: Boolean(usbDiscovery && usbDiscovery.enrollmentAvailable !== false && typeof usbDiscovery.enroll === 'function'), usbIdentificationAvailable: typeof usbDiscovery?.identify === 'function', usbWaveformAvailable: typeof usbDiscovery?.waveform === 'function', get handoffConfigured() { return Boolean(nativeRecording || handoff?.catalog.list().length); },
    async refreshInputs() {
      // Discovery and inventory may share one sequential framed connection.
      const [mediaResult, usbResult] = await Promise.allSettled([media.refresh(), ...(usbDiscovery ? [usbDiscovery.refresh()] : [])]);
      const nativeResult = nativeRecording ? (await Promise.allSettled([nativeRecording.refresh()]))[0] : handoff ? (await Promise.allSettled([handoff.refresh()]))[0] : null;
      const microphoneCount = media.catalog.list().filter(item => item.availability !== 'unavailable').length;
      const usbCount = usbDiscovery?.catalog.list().length || 0;
      const microphoneStatus = mediaResult.status === 'rejected' || ['unsupported', 'permission-denied', 'temporary-failure', 'unavailable'].includes(mediaResult.value?.status) ? 'Microphone discovery is unavailable.' : `${microphoneCount} microphone input${microphoneCount === 1 ? '' : 's'} detected.`;
      const nativeStatus = nativeResult ? nativeResult.status === 'rejected' ? `Protected recording availability check failed: ${nativeResult.reason?.message || 'unavailable'}.` : nativeRecording ? `${nativeRecording.catalog.list().length} trusted native recording input(s) available.` : handoff.status : 'Protected instrumentation handoff is not configured; physical recording is unavailable.';
      return `${microphoneStatus} ${usbDiscovery ? (usbResult.status === 'rejected' ? `USB discovery unavailable: ${usbResult.reason?.message || 'service failed'}.` : `${usbCount} USBTMC instrument${usbCount === 1 ? '' : 's'} detected.${usbDiscovery.status ? ` ${usbDiscovery.status}` : ''}`) : 'USB discovery is not configured.'} ${nativeStatus} Detection does not authorize recording.`;
    },
    async refreshUsbInputs() {
      if (!usbDiscovery) throw Error('USB discovery is not configured for this workspace. Physical instruments are not available here.');
      const found = await usbDiscovery.refresh();
      return `${found.length} USB instrument${found.length === 1 ? '' : 's'} discovered. Discovery alone does not authorize recording.`;
    },
    async enrollUsbInput(source, instanceId) {
      if (typeof usbDiscovery?.enroll !== 'function') throw Error('Trusted USB enrollment is not configured for this workspace.');
      await usbDiscovery.enroll(source, instanceId);
      if (nativeRecording) { await nativeRecording.refresh(); return 'USB enrollment completed. Select an available enrolled input and review each acquisition.'; }
      return 'USB enrollment completed. Direct recording still requires a connected acquisition provider and its own review.';
    },
    identifyUsbInput(source, instanceId, options) {
      if (typeof usbDiscovery?.identify !== 'function') throw Error('Instrument identification is not available in this workspace.');
      if (!usbDiscovery.catalog.list().some(item => item.id === source && item.instanceId === instanceId && item.origin === 'physical' && item.availability === 'needs-enrollment')) throw Error('Select a currently detected USBTMC instrument first.');
      return usbDiscovery.identify(source, instanceId, options);
    },
    waveformUsbInput(source, instanceId, operation, documentId, documentRevision, options) {
      if (typeof usbDiscovery?.waveform !== 'function') throw Error('Instrument waveform operations are unavailable.');
      if (!usbDiscovery.catalog.list().some(item => item.id === source && item.instanceId === instanceId && item.origin === 'physical' && item.availability === 'needs-enrollment')) throw Error('Select a currently detected USBTMC instrument first.');
      return usbDiscovery.waveform(source, instanceId, operation, documentId, documentRevision, options);
    },
    authorizeMicrophone(event, source) { return media.authorize(event, source); },
    closeOtherMicrophone(id, instanceId) { return media.closeOther(id, instanceId); },
    resolve(id, instanceId) {
      if (isBuiltInRecordingSource(id, instanceId) && (includeSimulations || id === 'generator')) return Object.freeze({ mode: 'built-in', kind: id === 'scope' ? 'scope' : 'generator' });
      const browser = media.resolve(id, instanceId); if (browser) return browser;
      const native = nativeRecording?.resolve(id, instanceId) || handoff?.resolve(id, instanceId); if (native) return native;
      if (!includeSimulations) return null;
      if (tek.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'scope', createProvider: tek.createProvider, configure: tek.configure,
          description: 'Simulated USBTMC: a synthetic trace of 16–100000 samples. Select one channel, a voltage full scale and an explicit rate mode.' });
      if (microphone.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'microphone', createProvider: microphone.createProvider, configure: microphone.configure, defaultChannels: [0, 1] });
      const rigolChoice = rigol.catalog.list().find(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available');
      if (rigolChoice) return Object.freeze({ mode: 'reviewed', kind: 'scope', createProvider: () => rigol.createProvider(rigolChoice), configure: rigol.configure, defaultDuration: 0.01,
        description: 'Simulated Rigol stopped-screen BYTE transfer: 16–1000 points. Select one channel, a voltage full scale and an explicit rate mode.' });
      if (generator.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'generator', createProvider: generator.createProvider, configure: generator.configure });
      return null;
    },
    dispose() { media.dispose(); tek?.dispose(); microphone?.dispose(); rigol?.dispose(); generator?.dispose(); nativeRecording?.dispose(); handoff?.dispose(); }
  });
}
