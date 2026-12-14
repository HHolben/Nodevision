// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativeUsbAudio.mjs
// Bind a reviewed USB endpoint to an isolated ALSA PortAudio capture provider.
import { createLinuxNativePortAudio } from './LinuxNativePortAudio.mjs';
import { createLinuxUsbAudioDiscovery } from './LinuxUsbAudioDiscovery.mjs';
import { parseUsbAudioPolicy, sameUsbAudioEndpoint } from './UsbAudioBinding.mjs';

export function createLinuxNativeUsbAudio({ gate, discovery, makePortAudio = createLinuxNativePortAudio, intervalMs = 2000 } = {}) {
  const policy = parseUsbAudioPolicy(gate?.usbAudioPolicy);
  if (typeof gate?.assertCurrent !== 'function' || !gate.environment || !Number.isSafeInteger(gate.protectedUid) || !Number.isSafeInteger(gate.ordinaryUid) || typeof makePortAudio !== 'function' || !Number.isSafeInteger(intervalMs) || intervalMs < 100 || intervalMs > 10000) throw TypeError('A reviewed USB audio deployment is required.');
  discovery ||= createLinuxUsbAudioDiscovery({ policy, protectedUid: gate.protectedUid, ordinaryUid: gate.ordinaryUid });
  if (typeof discovery.observe !== 'function') throw TypeError('USB audio discovery is required.');
  let disposed = false, generation = 0, snapshot, candidate, pa; const monitors = new Set();
  async function verifyPhysical(expected = snapshot, token = generation) {
    if (disposed || !expected || generation !== token || !sameUsbAudioEndpoint(expected, snapshot)) throw Error('USB audio enrollment is unavailable or stale.');
    await gate.assertCurrent(); const current = await discovery.observe(); await gate.assertCurrent();
    if (disposed || generation !== token || !sameUsbAudioEndpoint(expected, snapshot) || !sameUsbAudioEndpoint(expected, current)) throw Error('USB audio endpoint changed or disappeared.');
  }
  async function verifyBackend(source, instanceId, token = generation) {
    if (generation !== token || !candidate || candidate.id !== source || candidate.instanceId !== instanceId) throw Error('USB audio selection is stale.');
    const selection = await pa.resolveCandidate(source, instanceId);
    if (generation !== token || candidate?.id !== source || candidate?.instanceId !== instanceId || selection.name !== 'nv_usb_capture' || selection.host_api !== 'ALSA' || selection.max_input_channels < 1) throw Error('Configured USB microphone is not the selected ALSA endpoint.');
    return selection;
  }
  function monitorFactory({ enrollment }) {
    const token = generation, expected = snapshot, selected = candidate;
    let stopped = false, running = false, checking = false, timer;
    const invalidate = reason => { if (stopped) return; stopped = true; clearInterval(timer); monitors.delete(monitor); enrollment.invalidate(reason); };
    const monitor = Object.freeze({
      async check() {
        if (stopped || !selected) throw Error('USB audio monitoring is unavailable.');
        try { await verifyPhysical(expected, token); await verifyBackend(selected.id, selected.instanceId, token); await verifyPhysical(expected, token); }
        catch (error) { invalidate('USB audio binding changed before acquisition.'); throw error; }
      },
      start() {
        if (stopped) throw Error('USB audio monitoring is unavailable.');
        if (running) return; running = true;
        // Opening an exclusive ALSA hw endpoint can make PortAudio rediscovery
        // fail while recording. Monitor the actual kernel device instead.
        timer = setInterval(() => {
          if (checking) return invalidate('USB audio identity monitoring stalled.');
          checking = true; void verifyPhysical(expected, token).catch(() => invalidate('USB audio endpoint changed or disappeared.')).finally(() => { checking = false; });
        }, intervalMs); timer.unref?.();
      },
      dispose() { if (stopped) return; stopped = true; clearInterval(timer); monitors.delete(monitor); }
    });
    monitors.add(monitor); return monitor;
  }
  const environment = Object.fromEntries(['HOME', 'XDG_RUNTIME_DIR', 'PULSE_SERVER', 'PIPEWIRE_REMOTE', 'DBUS_SESSION_BUS_ADDRESS'].filter(key => gate.environment[key]).map(key => [key, gate.environment[key]]));
  pa = makePortAudio({ environment, alsaConfig: '/etc/nodevision-instrumentation/usb-audio-alsa.conf', monitorFactory });
  if (!pa || typeof pa.refresh !== 'function' || typeof pa.resolveCandidate !== 'function' || typeof pa.enroll !== 'function' || typeof pa.dispose !== 'function' || typeof pa.catalog?.list !== 'function') throw TypeError('A restricted PortAudio provider is required.');
  const catalog = Object.freeze({ list: () => !disposed && snapshot && candidate ? pa.catalog.list() : [],
    subscribe: listener => pa.catalog.subscribe(listener) });
  return Object.freeze({ catalog,
    async refresh() {
      if (disposed) throw Error('USB audio discovery is disposed.');
      const token = ++generation;
      snapshot = undefined; candidate = undefined;
      await gate.assertCurrent(); const observed = await discovery.observe(); const choices = await pa.refresh();
      if (disposed || generation !== token) throw Error('USB audio discovery was superseded.');
      if (choices.length !== 1) throw Error('The restricted ALSA configuration must expose exactly one input.');
      snapshot = observed; candidate = choices[0];
      try { await verifyBackend(candidate.id, candidate.instanceId, token); await verifyPhysical(observed, token); }
      catch (error) { if (generation === token) { snapshot = undefined; candidate = undefined; } throw error; }
      return choices;
    },
    async resolveCandidate(source, instanceId) { await verifyPhysical(); const value = await verifyBackend(source, instanceId); await verifyPhysical(); return value; },
    async describeCandidate({ id, instanceId }) {
      await verifyPhysical(); await verifyBackend(id, instanceId); await verifyPhysical();
      return { vendor: policy.vendor, product: policy.product, serial: policy.serial, model: `USB audio card ${policy.cardId}, capture endpoint ${policy.device}` };
    },
    enroll({ source, instanceId, signal } = {}) {
      let cancelled = false, handle; const token = generation, expected = snapshot;
      const ready = (async () => {
        await verifyPhysical(expected, token); await verifyBackend(source, instanceId, token); await verifyPhysical(expected, token);
        if (cancelled || signal?.aborted) throw Error('USB microphone enrollment cancelled.');
        handle = pa.enroll({ source, instanceId, signal });
        try {
          const lease = await handle.ready; await verifyPhysical(expected, token);
          if (cancelled || signal?.aborted) throw Error('USB microphone enrollment cancelled.');
          return Object.freeze({ ...lease, createProvider(...args) {
            if (cancelled || disposed || generation !== token || !sameUsbAudioEndpoint(expected, snapshot)) throw Error('USB audio enrollment is stale.');
            return lease.createProvider(...args);
          } });
        } catch (error) { handle.dispose(); throw error; }
      })();
      return Object.freeze({ ready, dispose() { cancelled = true; handle?.dispose(); } });
    },
    createProvider() { throw Error('USB input requires trusted enrollment.'); },
    configure() { throw Error('USB input requires trusted enrollment.'); },
    dispose() { if (disposed) return; disposed = true; generation++; for (const monitor of monitors) monitor.dispose(); monitors.clear(); pa.dispose(); }
  });
}
