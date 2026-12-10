// Nodevision/ApplicationSystem/Instrumentation/client/MicrophoneDeviceList.mjs
// This module refreshes browser microphone choices without removing built-in recording sources.
import { showMicrophoneConfiguration } from './MicrophoneConfigurationView.mjs';
export function watchMicrophoneDeviceSelection({ document, canUseMicrophone, status }) {
  document.getElementById('device-select').addEventListener('change', event => {
    showMicrophoneConfiguration(document.getElementById('mic-configuration'), null);
    if (!event.target.value) status('Select an available input.');
    else if (event.target.value.startsWith('browser:')) status(canUseMicrophone() ? 'Microphone selected. Recording still requires a separate review.' : 'Microphone selected for inspection only. Physical recording remains disabled; selection grants no permission.');
    else if (event.target.value.startsWith('portaudio:')) status('PortAudio input selected. A separate acquisition review is required.');
    else status(event.target.value === 'scope-capture' ? 'Last completed simulated scope capture selected; Record stages it for review.' : 'Simulated input selected.');
  });
}
export function renderMicrophoneDevices({ catalog, document }) {
  const selection = document.getElementById('device-select'), previous = selection.value;
  for (const option of [...selection.options]) if (option.value.startsWith('browser:')) option.remove();
  for (const device of catalog.list()) {
    if (device.endpointKind === 'audioinput') {
      const option = document.createElement('option');
      const selectable = device.defaultRole === 'unknown' && ['available', 'needs-enrollment'].includes(device.availability);
      option.disabled = !selectable; option.value = `browser:${device.id}`;
      option.textContent = `${device.name} · ${device.endpointKind} · ${selectable ? (device.availability === 'needs-enrollment' ? 'enrollment required' : 'specific endpoint') : 'unavailable for capture'}`;
      selection.append(option);
    }
  }
  selection.value = previous;
}
export async function refreshMicrophoneDevices({ service, catalog, document, deviceManager, canUseMicrophone, status }) {
  showMicrophoneConfiguration(document.getElementById('mic-configuration'), null);
  const result = await service.consumer.refresh('browser.media');
  renderMicrophoneDevices({ catalog, document });
  deviceManager.render();
  status(`Discovery: ${result.status}.${canUseMicrophone() ? ' Select a specific microphone.' : ' Physical acquisition remains disabled.'}`);
}
