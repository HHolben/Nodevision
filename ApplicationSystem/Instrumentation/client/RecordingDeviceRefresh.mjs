// Nodevision/ApplicationSystem/Instrumentation/client/RecordingDeviceRefresh.mjs
// Refresh the protected recording inventory and append any trusted PortAudio source choices.
import { refreshMicrophoneDevices, watchMicrophoneDeviceSelection } from './MicrophoneDeviceList.mjs';
import { createMicrophoneEnrollmentUi } from './MicrophoneEnrollmentUi.mjs';

export async function refreshRecordingDevices({ service, catalog, document, deviceManager, canUseMicrophone, status, portAudioSurface }) {
  await refreshMicrophoneDevices({ service, catalog, document, deviceManager, canUseMicrophone, status });
  if (!portAudioSurface) return;
  await portAudioSurface.refresh();
  renderPortAudioDevices(document, portAudioSurface);
}

function renderPortAudioDevices(document, portAudioSurface) {
  const select = document.getElementById('device-select'), previous = select.value;
  for (const option of [...select.options]) if (option.value.startsWith('portaudio:')) option.remove();
  for (const item of portAudioSurface.catalog.list()) {
    const option = document.createElement('option'); option.value = `portaudio:${item.id}`; option.disabled = item.availability !== 'available';
    option.textContent = `${item.name} · ${portAudioSurface.simulatedOnly ? 'simulated test input' : 'PortAudio input'} · ${item.availability}`; select.append(option);
  }
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
}

export function watchPortAudioDevices(document, portAudioSurface) {
  if (!portAudioSurface) return () => {};
  let active = true;
  const unsubscribe = portAudioSurface.catalog.subscribe(() => queueMicrotask(() => { if (active) renderPortAudioDevices(document, portAudioSurface); }));
  return () => { active = false; unsubscribe(); };
}

export function checkRecordingSource({ portAudio, physical, portAudioSurface, canUseMicrophone }) {
  if (portAudio && !portAudioSurface) throw new Error('PortAudio recording is unavailable in this deployment.');
  if (physical && !canUseMicrophone() && !(portAudio && portAudioSurface.simulatedOnly)) throw new Error('Microphone selection is informational; physical recording remains disabled.');
}

export function initializeRecordingEnrollment({ service, document, session, status, refreshDevices, canUseMicrophone, canEnroll, run }) {
  const enrollment = createMicrophoneEnrollmentUi({ service, document, owner: session, status, refresh: refreshDevices, canUseMicrophone, canEnroll });
  document.getElementById('discover').addEventListener('click', run(() => { if (!canEnroll() || enrollment.pending) throw Error('Finish or discard the current operation before refreshing devices.'); return refreshDevices(); }));
  watchMicrophoneDeviceSelection({ document, canUseMicrophone, status });
  return enrollment;
}
