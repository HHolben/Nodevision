// Fixed ordinary-workspace recording environment. A trusted host may supply a different
// environment at editor construction; this default never exposes physical adapters.
import { simulatedRecordingCatalog, isBuiltInRecordingSource } from '/DeviceManagement/SimulatedRecordingSources.mjs';
import { createSimulatedTekRecordingProvider } from '/DeviceManagement/SimulatedTekRecordingProvider.mjs';
import { createSimulatedPortAudioRecordingProvider } from '/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createSimulatedRigolRecordingProvider } from '/DeviceManagement/SimulatedRigolRecordingProvider.mjs';
import { createSimulatedGeneratorRecordingProvider } from '/DeviceManagement/SimulatedGeneratorRecordingProvider.mjs';

export function createWavRecordingEnvironment({ usbDiscovery } = {}) {
  if (usbDiscovery && (typeof usbDiscovery.catalog?.list !== 'function' || typeof usbDiscovery.catalog?.subscribe !== 'function' || typeof usbDiscovery.refresh !== 'function')) throw TypeError('Invalid trusted USB discovery catalog.');
  const tek = createSimulatedTekRecordingProvider(), microphone = createSimulatedPortAudioRecordingProvider(), rigol = createSimulatedRigolRecordingProvider(), generator = createSimulatedGeneratorRecordingProvider();
  const catalog = Object.freeze({ list: () => [...simulatedRecordingCatalog.list(), ...tek.catalog.list(), ...microphone.catalog.list(), ...rigol.catalog.list(), ...generator.catalog.list(), ...(usbDiscovery?.catalog.list() || [])],
    subscribe(listener) { const a = simulatedRecordingCatalog.subscribe(listener), b = tek.catalog.subscribe(listener), c = microphone.catalog.subscribe(listener), d = rigol.catalog.subscribe(listener), e = generator.catalog.subscribe(listener), f = usbDiscovery?.catalog.subscribe(listener); return () => { a(); b(); c(); d(); e(); f?.(); }; } });
  return Object.freeze({ catalog,
    async refreshUsbInputs() {
      if (!usbDiscovery) throw Error('USB discovery is not configured for this workspace. Physical instruments are not available here.');
      const found = await usbDiscovery.refresh();
      return `${found.length} USB instrument${found.length === 1 ? '' : 's'} discovered. Discovery alone does not authorize recording.`;
    },
    async enrollUsbInput(source, instanceId) {
      if (typeof usbDiscovery?.enroll !== 'function') throw Error('Trusted USB enrollment is not configured for this workspace.');
      await usbDiscovery.enroll(source, instanceId);
      return 'USB enrollment completed. Direct recording still requires a connected acquisition provider and its own review.';
    },
    resolve(id, instanceId) {
      if (isBuiltInRecordingSource(id, instanceId)) return Object.freeze({ mode: 'built-in', kind: id === 'scope' ? 'scope' : 'generator' });
      if (tek.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'scope', createProvider: tek.createProvider, configure: tek.configure,
          description: 'Simulated USBTMC: a 100 Hz synthetic trace, 16–8192 samples. Select one channel, a voltage full scale and an explicit rate mode.' });
      if (microphone.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'microphone', createProvider: microphone.createProvider, configure: microphone.configure, defaultChannels: [0, 1] });
      const rigolChoice = rigol.catalog.list().find(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available');
      if (rigolChoice) return Object.freeze({ mode: 'reviewed', kind: 'scope', createProvider: () => rigol.createProvider(rigolChoice), configure: rigol.configure, defaultDuration: 0.01,
        description: 'Simulated Rigol stopped-screen BYTE transfer: 16–1000 points. Select one channel, a voltage full scale and an explicit rate mode.' });
      if (generator.catalog.list().some(item => item.id === id && item.instanceId === instanceId && item.origin === 'simulated' && item.availability === 'available'))
        return Object.freeze({ mode: 'reviewed', kind: 'generator', createProvider: generator.createProvider, configure: generator.configure });
      return null;
    },
    dispose() { tek.dispose(); microphone.dispose(); rigol.dispose(); generator.dispose(); }
  });
}
