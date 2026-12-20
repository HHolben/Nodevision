// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/app.mjs
// This isolated entry point requests discovery only on a direct user action.
import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createMicrophoneAuthorization } from './MicrophoneAuthorization.mjs';
import { createMicrophoneAcquisitionUi } from './MicrophoneAcquisitionUi.mjs';
import { createBrowserMicrophoneCompanion } from './BrowserMicrophoneCompanion.mjs';

const el = id => document.getElementById(id), service = createApplicationDeviceService();
const shellOrigin = document.querySelector('meta[name="nodevision-browser-embedded"]')?.content || '';
const focused = () => document.visibilityState !== 'hidden' && document.hasFocus();
const dismiss = () => { if (shellOrigin) window.parent.postMessage({ type: 'nodevision-microphone-dismiss' }, shellOrigin); };
function enterRecordingMode() {
  if (!shellOrigin) return;
  document.body.classList.add('embedded-recording');
  for (const id of ['discover', 'microphone', 'channels', 'authorize', 'requested-microphone', 'discovery-help', 'handoff-help', 'advanced-channel-options']) el(id).hidden = true;
  for (const selector of ['label[for="microphone"]', 'label[for="channels"]', 'h1']) { const node = document.querySelector(selector); if (node) node.hidden = true; }
  el('preview').width = 360; el('preview').height = 80;
  window.parent.postMessage({ type: 'nodevision-microphone-authorized' }, shellOrigin);
}
const owner = service.trusted.permissionAdmin.createSession('Isolated browser microphone');
let closed = false, acquisition, companion, authStatus = 'discovery-required', hadAuthorization = false;
const authorization = createMicrophoneAuthorization({ service, owner, onChange(update) {
  if (closed) return;
  if (update.state === 'authorized') hadAuthorization = true;
  else if (hadAuthorization && update.state === 'discovery-required') { hadAuthorization = false; if (shellOrigin) window.parent.postMessage({ type: 'nodevision-microphone-invalidated' }, shellOrigin); }
  authStatus = update.reason === 'permission-denied' ? 'permission-denied' : update.state;
  el('status').textContent = ({ 'waiting-permission': 'Waiting for browser microphone permission.',
    'selection-required': 'Select a specific microphone to authorize.', selecting: 'Checking the selected microphone.',
    authorized: shellOrigin ? `Microphone authorized: ${el('microphone').selectedOptions[0]?.textContent || 'selected microphone'}.` : 'Microphone authorized in this isolated window.',
    'discovery-required': 'Microphone discovery requires authorization.' })[update.state] || update.reason;
  if (update.reason && !['platform-granted'].includes(update.reason)) el('status').textContent += ` ${update.reason}`;
  el('discover').disabled = ['waiting-permission', 'selecting'].includes(update.state);
  el('authorize').disabled = !['selection-required', 'authorized'].includes(update.state) || !el('microphone').value;
  acquisition?.refresh();
} });
if (document.querySelector('meta[name="nodevision-browser-handoff"]')) {
  el('handoff-help').textContent = shellOrigin ? 'Choose and authorize a microphone. Afterward, configure the WAV recording and choose Record.' : 'To enable Record here, first click Record in the WAV editor. Return here to approve and start the request. Audio stays here until you explicitly release it to the workspace.';
  for (const id of ['rate-label', 'rate', 'duration-label', 'duration']) el(id).hidden = true;
  companion = createBrowserMicrophoneCompanion({ document, authorization, acquisition: () => acquisition, authorizationStatus: () => authStatus,
    embedded: Boolean(shellOrigin),
    onReleased: () => { if (shellOrigin) window.parent.postMessage({ type: 'nodevision-microphone-released' }, shellOrigin); },
    onDisconnected: () => { if (shellOrigin) window.parent.postMessage({ type: 'nodevision-microphone-invalidated' }, shellOrigin); } });
}
acquisition = createMicrophoneAcquisitionUi({ document, authorization, remote: companion,
  ...(shellOrigin ? { requestProposal: () => window.parent.postMessage({ type: 'nodevision-microphone-record-request' }, shellOrigin) } : {}) });
if (shellOrigin) {
  const interrupt = () => { void acquisition.interrupt().catch(error => { if (!closed) el('capture-status').textContent = String(error?.message || error); }); };
  window.addEventListener('blur', interrupt);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') interrupt(); });
  el('discovery-help').textContent = 'Enable microphone discovery and grant browser permission if requested. Discovery briefly opens and stops a microphone; authorization briefly checks the selected microphone and stops it before recording.';
  el('release').textContent = 'Use recording in WAV editor';
  el('deny-release').textContent = 'Discard recording';
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== shellOrigin) return;
    if (event.data?.type === 'nodevision-microphone-draft') companion?.updateDraft(event.data.draft, event.data.reason);
    if (event.data?.type === 'nodevision-microphone-edit-request') void acquisition.interrupt().then(() => window.parent.postMessage({ type: 'nodevision-microphone-edit-ready' }, shellOrigin)).catch(error => { if (!closed) el('capture-status').textContent = String(error?.message || error); });
  });
  el('close-panel').hidden = false;
  el('close-panel').addEventListener('click', async event => {
    if (!event.isTrusted) return;
    await acquisition.cancel().catch(() => {}); await companion?.failed('acquisition');
    authorization.invalidate(); dismiss();
  });
}
async function refresh() {
  // Do not let an old device list be selected while a newly authorized
  // discovery is still replacing it.
  el('microphone').disabled = true; el('authorize').disabled = true;
  await service.consumer.refresh('browser.media');
  if (closed) return;
  const select = el('microphone'); select.replaceChildren(new Option('Choose a microphone', ''));
  for (const item of service.consumer.list()) {
    const descriptor = item.descriptor;
    if (descriptor.endpoint?.kind !== 'audioinput' || descriptor.endpoint.defaultRole !== 'unknown' || item.state.availability !== 'available') continue;
    select.add(new Option(descriptor.name || 'Microphone (name unavailable)', descriptor.identity.runtimeId));
  }
  acquisition.refresh();
}
el('discover').addEventListener('click', async event => {
  try { if (shellOrigin && !focused()) throw Error('Focus the microphone panel to authorize discovery.'); const result = await authorization.authorizeDiscovery(event); if (result.status === 'platform-granted') await refresh(); }
  catch (error) { if (!closed) el('status').textContent = String(error?.message || error); }
});
el('microphone').addEventListener('change', () => { authorization.resetSelection(); el('authorize').disabled = !el('microphone').value || authorization.state !== 'selection-required'; });
el('channels').addEventListener('change', () => { el('advanced-channels').value = ''; authorization.resetSelection(); });
el('advanced-channels').addEventListener('change', () => { el('channels').value = el('advanced-channels').value || 'mono'; authorization.resetSelection(); });
el('authorize').addEventListener('click', async event => {
  try { if (shellOrigin && !focused()) throw Error('Focus the microphone panel to authorize the selected input.'); const mode = el('channels').value;
    const selected = await authorization.select(event, el('microphone').value, mode === 'mono' ? 'auto-mono' : mode === 'mix' ? 2 : Number(mode));
    if (shellOrigin && !focused()) { authorization.invalidate(); throw Error('Microphone selection was interrupted. Authorize it again.'); }
    el('channel-help').textContent = (mode === 'mono' || mode === 'mix') && selected.channels === 2 ? 'Mono recording: the two microphone input channels will be averaged.' : selected.channels === 1 ? 'Mono recording: one microphone input channel.' : 'Stereo recording: both microphone input channels will be preserved.';
    if (event.isTrusted) enterRecordingMode(); }
  catch (error) { if (!closed) el('status').textContent = String(error?.message || error); }
});
window.addEventListener('pagehide', () => { closed = true; companion?.dispose(); acquisition.dispose(); authorization.dispose(); service.dispose(); }, { once: true });
