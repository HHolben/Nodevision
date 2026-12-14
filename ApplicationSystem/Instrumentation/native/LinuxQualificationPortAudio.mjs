// Nodevision/ApplicationSystem/Instrumentation/native/LinuxQualificationPortAudio.mjs
// Select only the root-reviewed, hardware-free P2 ALSA endpoint in a guarded guest.
import { createLinuxNativePortAudio } from './LinuxNativePortAudio.mjs';

export function createLinuxQualificationPortAudio({ gate, makePortAudio = createLinuxNativePortAudio } = {}) {
  if (!gate?.qualificationAudio || typeof gate.assertCurrent !== 'function' || !gate.environment || typeof makePortAudio !== 'function') throw TypeError('A verified qualification guest is required.');
  const environment = Object.fromEntries(['HOME', 'XDG_RUNTIME_DIR', 'PULSE_SERVER', 'PIPEWIRE_REMOTE', 'DBUS_SESSION_BUS_ADDRESS'].filter(key => gate.environment[key]).map(key => [key, gate.environment[key]]));
  const pa = makePortAudio({ environment, alsaConfig: '/etc/nodevision-instrumentation/p2-clocked-alsa.conf', pluginDirectory: '/opt/nodevision-instrumentation/p2-audio' });
  let candidate, disposed = false;
  async function checked(id, instanceId) {
    if (disposed || !candidate || candidate.id !== id || candidate.instanceId !== instanceId) throw Error('Qualification audio selection is stale.');
    await gate.assertCurrent(); const selected = await pa.resolveCandidate(id, instanceId); await gate.assertCurrent();
    if (selected.name !== 'nv_p2_clocked' || selected.host_api !== 'ALSA' || selected.max_input_channels !== 2 || selected.default_sample_rate !== 48000) throw Error('Unexpected qualification audio endpoint.');
    return selected;
  }
  const catalog = Object.freeze({ list: () => !disposed && candidate ? pa.catalog.list() : [], subscribe: listener => pa.catalog.subscribe(listener) });
  return Object.freeze({ catalog,
    async refresh() {
      candidate = undefined; await gate.assertCurrent(); const choices = await pa.refresh();
      if (choices.length !== 1) throw Error('Expected one qualification-only audio endpoint.');
      candidate = choices[0];
      try { await checked(candidate.id, candidate.instanceId); } catch (error) { candidate = undefined; throw error; }
      return choices;
    },
    resolveCandidate: checked,
    async describeCandidate({ id, instanceId }) { await checked(id, instanceId); return { vendor: 'synthetic', product: 'clocked ALSA', serial: 'qualification-only', model: 'Hardware-free P2 signal' }; },
    enroll({ source, instanceId, signal } = {}) {
      let cancelled = false, handle;
      const ready = (async () => {
        await checked(source, instanceId); if (cancelled || signal?.aborted) throw Error('Qualification enrollment cancelled.');
        handle = pa.enroll({ source, instanceId, signal });
        try { const lease = await handle.ready; await gate.assertCurrent(); if (cancelled || signal?.aborted) throw Error('Qualification enrollment cancelled.'); return lease; }
        catch (error) { handle.dispose(); throw error; }
      })();
      return Object.freeze({ ready, dispose() { cancelled = true; handle?.dispose(); } });
    },
    createProvider() { throw Error('Qualification input requires trusted enrollment.'); }, configure() { throw Error('Qualification input requires trusted enrollment.'); },
    dispose() { if (disposed) return; disposed = true; pa.dispose(); }
  });
}
