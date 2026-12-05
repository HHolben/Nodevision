// Nodevision/ApplicationSystem/Instrumentation/client/entry.mjs
// This module owns protected recording controls, reviewed source selection, and the in-memory WAV document.

import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { inspectPcm16RecordingFile } from '../../public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';
import { createSimulatedInstrumentSource } from './SimulatedInstrumentSource.mjs';
import { createSimulatedScopePanel } from './SimulatedScopePanel.mjs';
import { createFunctionGeneratorPanel } from './FunctionGeneratorPanel.mjs';
import { createVirtualSettingsUi } from './VirtualSettingsUi.mjs';
import { createMicrophoneEnrollmentUi } from './MicrophoneEnrollmentUi.mjs';
import { showMicrophoneConfiguration } from './MicrophoneConfigurationView.mjs';
import { createProtectedRecordingUi } from './ProtectedRecordingUi.mjs';
import { createVirtualControlsPanel } from './VirtualControlsPanel.mjs';

const el = id => document.getElementById(id), service = createApplicationDeviceService(window);
const authority = service.trusted.permissionAdmin, session = authority.createSession('Protected instrumentation window');
let principal = authority.createPrincipal(session, 'Protected WAV recorder');
const source = createSimulatedInstrumentSource(service);
const generatorPanel = createFunctionGeneratorPanel(service, document);
const scopePanel = createSimulatedScopePanel(service, document, generatorPanel);
const virtualControls = createVirtualControlsPanel(service, document);
createVirtualSettingsUi(document);
let wav, controller, disposed = false, epoch = 0, review, approvedSession, settings, playbackUrl, cleanupStatus = 'not-started', forwardUpdate = () => {};
let preparing = false, closing = false, microphoneBinding, microphoneAdapter, persistence;
const canUseMicrophone = () => document.featurePolicy?.allowsFeature('microphone') === true;
el('launch-notice').textContent = canUseMicrophone() ? 'Experimental protected surface · Microphone access requires explicit discovery and recording approvals.' : 'Experimental protected surface · Simulation only · Physical devices are disabled.';

function status(value) { el('status').textContent = value; }
function clearPlayback() {
  const audio = el('playback'); audio.pause(); audio.removeAttribute('src'); audio.load();
  if (playbackUrl) URL.revokeObjectURL(playbackUrl); playbackUrl = undefined;
}
function waveform() {
  const canvas = el('waveform'), context = canvas.getContext('2d'), format = inspectPcm16RecordingFile(wav.snapshot());
  context.clearRect(0, 0, canvas.width, canvas.height); context.strokeStyle = '#2365a0'; context.beginPath();
  const middle = canvas.height / 2;
  for (let x = 0; x < canvas.width; x++) {
    const first = Math.floor(x * format.frames / canvas.width), last = Math.floor((x + 1) * format.frames / canvas.width);
    let low = 0, high = 0;
    for (let i = first; i < last; i++) { const sample = format.view.getInt16(format.data.start + i * format.align, true) / 32768; low = Math.min(low, sample); high = Math.max(high, sample); }
    context.moveTo(x, middle - high * middle); context.lineTo(x, middle - low * middle);
  }
  context.stroke();
  el('document-info').textContent = `${format.channels} channel(s), ${format.rate} Hz, ${format.frames} frames${wav.isDirty ? ' · edited' : ''}`;
}
function replaceDocument(bytes, identity = null) {
  const next = createWavRecordingDocument({ id: identity?.id || 'protected-memory', bytes, diskRevision: identity?.diskRevision || 'memory-only' });
  clearPlayback(); review?.dispose(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; controller?.dispose(); wav?.dispose(); epoch++; wav = next;
  controller = createRecordingController(wav, { sourceLabel: 'Recording', createSession(options) {
    if (!approvedSession) throw new Error('A reviewed acquisition is required.');
    forwardUpdate = options.onUpdate; const result = approvedSession; approvedSession = null; return result;
  }, onChange: update => {
    if (!disposed) {
      cleanupStatus = update.cleanupStatus;
      status(`${update.state}: ${update.frames} frames${update.reason ? ` · ${update.reason}` : ''}`);
      const elapsed = settings ? `${(update.frames / settings.sampleRate).toFixed(2)} / ${settings.duration.toFixed(2)} s` : '0 s';
      const actual = microphoneAdapter?.status?.mediaSettings;
      if (settings?.physical) showMicrophoneConfiguration(el('mic-configuration'), microphoneAdapter?.status);
      const phase = settings?.physical && update.state === 'recording' && !actual ? 'initializing / awaiting browser permission' : update.state;
      const remaining = settings ? Math.max(0, settings.duration - update.frames / settings.sampleRate).toFixed(2) : '0.00';
      el('session-info').textContent = `${settings?.source || 'Simulated input'} · ${phase} · ${elapsed}, ${remaining} s capacity left · cleanup ${cleanupStatus}${actual ? ` · browser track: ${actual.channelCount ?? '?'} channel(s), ${actual.sampleRate ?? '?'} Hz; context ${microphoneAdapter.status.contextSampleRate ?? '?'} Hz; reported processing echo ${actual.echoCancellation ?? '?'}, noise ${actual.noiseSuppression ?? '?'}, gain ${actual.autoGainControl ?? '?'}` : ''}`;
    }
  } });
  persistence?.setIdentity(identity); waveform();
}
function allowReplacement() {
  if (preparing || closing || wav.isSaving || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Apply or discard the current recording and finish saving first.');
  return !wav.isDirty || window.confirm('Discard the edited recording in this window?');
}
function run(action) { return async event => { try { await action(event); } catch (error) { status(error.message || 'Operation failed.'); } }; }
function emptyWav(channels = 1) { return encodeWav({ sampleRate: 48000, channels: Array.from({ length: channels }, () => new Float32Array(0)) }); }
persistence = createProtectedRecordingUi({ document, getDocument: () => wav, canReplace: allowReplacement, ready: () => !preparing && !closing && controller.state === 'idle' && review?.state !== 'pending', replace: replaceDocument, redraw: waveform, status, run });

async function refreshDevices() {
  showMicrophoneConfiguration(el('mic-configuration'), null);
  const result = await service.consumer.refresh('browser.media');
  const list = el('devices'), selection = el('device-select'); list.replaceChildren();
  while (selection.options.length > 1) selection.remove(1);
  for (const device of service.consumer.list()) {
    const item = document.createElement('li'), descriptor = device.descriptor;
    item.textContent = `${descriptor.name || 'Unnamed browser endpoint'} · ${descriptor.endpoint?.kind || descriptor.classifications[0]} · ${device.state.availability} · ${descriptor.origin} · ${descriptor.channels.length} channel(s) · authorization ${device.state.authorization}`;
    list.append(item);
    if (descriptor.identity.providerId === 'browser.media') {
      const option = document.createElement('option');
      const selectable = descriptor.endpoint?.kind === 'audioinput' && descriptor.endpoint?.defaultRole === 'unknown' && device.state.availability === 'available';
      option.disabled = !selectable; option.value = selectable ? `browser:${descriptor.identity.runtimeId}` : '';
      option.textContent = `${descriptor.name || 'Unnamed browser endpoint'} · ${descriptor.endpoint?.kind || 'unknown'} · ${selectable ? 'specific endpoint' : 'unavailable for capture'}`;
      selection.append(option);
    }
  }
  if (!list.childElementCount) { const item = document.createElement('li'); item.textContent = `No visible endpoints (${result.status}).`; list.append(item); }
  status(`Discovery: ${result.status}.${canUseMicrophone() ? ' Select a specific microphone.' : ' Physical acquisition remains disabled.'}`);
}
const canEnroll = () => !preparing && !closing && controller?.state === 'idle' && review?.state !== 'pending';
const enrollment = createMicrophoneEnrollmentUi({ service, document, owner: session, status, refresh: refreshDevices, canUseMicrophone, canEnroll });
el('discover').addEventListener('click', run(() => { if (!canEnroll() || enrollment.pending) throw Error('Finish or discard the current operation before refreshing devices.'); return refreshDevices(); }));
el('device-select').addEventListener('change', () => {
  showMicrophoneConfiguration(el('mic-configuration'), null);
  if (el('device-select').value.startsWith('browser:')) status(canUseMicrophone() ? 'Microphone selected. Recording still requires a separate review.' : 'Microphone selected for inspection only. Physical recording remains disabled; selection grants no permission.');
  else status('Simulated input selected.');
});
el('record').addEventListener('click', run(async () => {
  if (preparing || closing || enrollment.pending || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.');
  const selection = el('device-select').value, physical = selection.startsWith('browser:'), originalEpoch = epoch, revision = wav.revision;
  if (physical && !canUseMicrophone()) throw new Error('Microphone selection is informational; physical recording remains disabled.');
  review?.dispose(); microphoneBinding?.dispose(); microphoneBinding = null; microphoneAdapter = null;
  authority.disposePrincipal(principal); principal = authority.createPrincipal(session, 'Protected WAV recorder');
  const rate = physical ? Number(el('mic-rate').value) : wav.format.sampleRate, channels = physical ? Number(el('mic-channels').value) : 1;
  const duration = physical ? Number(el('mic-duration').value) : 0.5, maxFrames = Math.round(rate * duration);
  if (!Number.isSafeInteger(rate) || rate < (physical ? 8000 : 880) || rate > (physical ? 192000 : 768000) || ![1, 2].includes(channels) || channels > wav.format.channels || (physical && channels !== wav.format.channels) || !Number.isFinite(duration) || duration <= 0 || duration > 120 || !Number.isSafeInteger(maxFrames) || maxFrames < 1 || maxFrames * channels > 4000000) throw new Error('Choose matching microphone and WAV channels, rate and capacity within the recording limit.');
  const projected = Math.round(maxFrames * wav.format.sampleRate / rate), finalFrames = Math.max(wav.format.frames, (el('placement').value === 'append' ? wav.format.frames : 0) + projected);
  if (rate / wav.format.sampleRate > 16 || rate / wav.format.sampleRate < 1 / 16 || !projected || projected * wav.format.channels > 4000000 || finalFrames * wav.format.channels * 2 + wav.byteLength - wav.format.frames * wav.format.channels * 2 > 64 * 1024 * 1024) throw new Error('The selected capture exceeds the WAV conversion or size limit.');
  settings = { sampleRate: rate, duration, channels, destination: 0, mode: el('placement').value, startFrame: 0, physical, source: physical ? 'Microphone' : 'Simulated input' };
  let channelIds = [source.channelId], adapter = source.createAdapter(), runtimeId = source.runtimeId;
  if (physical) {
    showMicrophoneConfiguration(el('mic-configuration'), null);
    const processing = { echoCancellation: el('mic-echo').checked, noiseSuppression: el('mic-noise').checked, autoGainControl: el('mic-gain').checked };
    preparing = true; status('Preparing the selected microphone and checking its current endpoint.');
    try {
      const prepared = await enrollment.prepare(selection.slice('browser:'.length), channels, processing);
      if (disposed || epoch !== originalEpoch || wav.revision !== revision || selection !== el('device-select').value || controller.state !== 'idle') { prepared.binding.dispose(); throw new Error('The document or microphone selection changed during preparation.'); }
      microphoneBinding = prepared.binding; microphoneAdapter = adapter = prepared.adapter; channelIds = prepared.channelIds; runtimeId = selection.slice('browser:'.length); settings.source = `Microphone: ${prepared.binding.selection.label}`;
    } finally { preparing = false; }
  }
  const configuration = { sampleRate: rate, channelIds, unit: 'normalized', mode: 'finite', maxFrames, encoding: 'float32' };
  review = service.trusted.prepareAcquisitionReview({ principal, runtimeId, configuration, adapter, onUpdate: value => forwardUpdate(value) });
  const info = review.description, processing = info.processing ? ` · requested processing ${JSON.stringify(info.processing)}` : '';
  el('review-details').textContent = `${info.consumer} · ${info.device} · ${info.operation} · ${info.channels.join(', ')} · ${info.sampleRate} Hz requested · ${info.durationSeconds} seconds capacity · ${info.unit} · ${info.lifetime} · target WAV ${wav.format.sampleRate} Hz, ${wav.format.channels} channel(s)${rate !== wav.format.sampleRate ? ' (sample-rate conversion)' : ''}${processing}${physical ? ' · browser authorization is separate; track settings may differ.' : ' · simulated source.'}`;
  el('review').showModal(); el('session-info').textContent = 'Acquisition: awaiting one-use review'; status(`Review the ${physical ? 'microphone' : 'simulated'} acquisition.`);
}));
el('approve').addEventListener('click', run(async event => {
  if (!event.isTrusted) throw new Error('Approval requires a direct user action.');
  if (!review || review.state !== 'pending') throw new Error('No acquisition is awaiting review.');
  const activeReview = review;
  try { approvedSession = activeReview.decide('approve'); el('review').close(); await controller.start(settings); }
  catch (error) { if (settings?.physical) showMicrophoneConfiguration(el('mic-configuration'), microphoneAdapter?.status); approvedSession = null; activeReview.dispose(); if (review === activeReview) review = null; microphoneBinding?.dispose(); microphoneBinding = null; throw error; }
}));
el('deny').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Denial requires a direct user action.');
  if (!review || review.state !== 'pending') throw new Error('No acquisition is awaiting review.');
  review.decide('deny'); review = null; microphoneBinding?.dispose(); microphoneBinding = null; authority.disposePrincipal(principal); principal = authority.createPrincipal(session, 'Protected WAV recorder');
  el('review').close(); el('session-info').textContent = 'Acquisition: denied'; status('Acquisition denied.');
}));
el('review').addEventListener('close', () => {
  if (!el('review').open && review?.state === 'pending') { review.cancel(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; el('session-info').textContent = 'Acquisition: cancelled'; status('Acquisition review cancelled.'); }
});
el('cancel-review').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Cancellation requires a direct user action.');
  if (el('review').open) el('review').close();
}));
el('revoke').addEventListener('click', run(async event => {
  if (!event.isTrusted) throw new Error('Revocation requires a direct user action.');
  if (!review || closing) throw new Error('No acquisition is available to revoke.');
  const currentReview = review, currentBinding = microphoneBinding; closing = true;
  try { currentReview.revoke(); const pending = controller.cancel(); status('Revoking acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: revoking · cleanup pending'; await pending; if (review === currentReview) review = null; currentBinding?.dispose(); if (microphoneBinding === currentBinding) microphoneBinding = null; }
  finally { closing = false; }
  if (el('review').open) el('review').close();
  const warning = ['adapter-stop-failed', 'timed-out'].includes(cleanupStatus) ? ` Cleanup ${cleanupStatus}; the device may still be in use.` : '';
  el('session-info').textContent = `Acquisition: revoked · cleanup ${cleanupStatus}`; status(`Acquisition revoked and pending samples discarded.${warning}`);
}));
el('stop').addEventListener('click', run(async () => { if (closing) throw new Error('Device cleanup is still pending.'); if (controller.state !== 'recording') throw new Error('No recording is active.'); closing = true; try { const pending = controller.stop(); status('Stopping acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: stopping · cleanup pending'; await pending; } finally { closing = false; } }));
el('apply').addEventListener('click', run(() => { controller.apply(); clearPlayback(); review?.dispose(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; waveform(); }));
el('discard').addEventListener('click', run(async () => { if (closing) throw new Error('Device cleanup is still pending.'); const currentReview = review, currentBinding = microphoneBinding; closing = true; try { const pending = controller.cancel(); status('Discarding acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: discarding · cleanup pending'; await pending; if (el('status').textContent === 'Discarding acquisition; cleanup pending.') status('Recording discarded.'); currentReview?.dispose(); if (review === currentReview) review = null; currentBinding?.dispose(); if (microphoneBinding === currentBinding) microphoneBinding = null; } finally { closing = false; } }));
el('undo').addEventListener('click', run(() => { if (closing || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.'); if (wav.undo()) clearPlayback(); waveform(); }));
el('redo').addEventListener('click', run(() => { if (closing || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.'); if (wav.redo()) clearPlayback(); waveform(); }));
el('prepare-playback').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Playback preparation requires a direct user action.');
  if (closing || controller.state !== 'idle') throw new Error('Apply or discard the current recording first.');
  clearPlayback(); playbackUrl = URL.createObjectURL(new Blob([wav.snapshot()], { type: 'audio/wav' }));
  el('playback').src = playbackUrl; status('Playback is ready in this window.');
}));
el('play').addEventListener('click', run(async event => {
  if (!event.isTrusted) throw new Error('Playback requires a direct user action.');
  if (!playbackUrl || controller.state !== 'idle') throw new Error('Prepare the committed recording for playback first.');
  await el('playback').play(); status('Playing the recording in this window.');
}));
el('pause').addEventListener('click', run(() => { el('playback').pause(); status('Playback paused.'); }));
el('new').addEventListener('click', run(() => { if (allowReplacement()) { const channels = Number(el('new-channels').value); if (![1, 2].includes(channels)) throw Error('Select mono or stereo.'); replaceDocument(emptyWav(channels)); status('New in-memory WAV.'); } }));
el('open').addEventListener('change', run(async event => {
  const file = event.target.files?.[0]; event.target.value = '';
  if (!file || !allowReplacement()) return;
  if (file.size > 64 * 1024 * 1024) throw new Error('WAV exceeds the 64 MiB limit.');
  const current = epoch, revision = wav.revision, bytes = await file.arrayBuffer();
  if (disposed || current !== epoch || wav.revision !== revision || controller.state !== 'idle' || review?.state === 'pending') throw new Error('The document changed while opening the file.');
  replaceDocument(bytes); status('Opened an in-memory PCM16 WAV copy.');
}));
el('export').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Export requires a direct user action.');
  if (closing || controller.state !== 'idle') throw new Error('Apply or discard the current recording before export.');
  if (!window.confirm('Export a WAV copy? A file saved to a shared location can be read by other applications and the ordinary Nodevision workspace.')) return;
  const url = URL.createObjectURL(new Blob([wav.snapshot()], { type: 'audio/wav' }));
  const link = document.createElement('a'); link.href = url; link.download = 'nodevision-recording.wav'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000); status('Export requested. The in-memory document remains open.');
}));
window.addEventListener('pagehide', () => {
  disposed = true; epoch++; clearPlayback(); review?.dispose(); microphoneBinding?.dispose(); controller?.dispose(); wav?.dispose(); enrollment.dispose(); virtualControls.dispose(); scopePanel.dispose(); generatorPanel.dispose(); authority.disposePrincipal(principal); authority.disposeSession(session); source.dispose(); service.dispose();
}, { once: true });
replaceDocument(emptyWav());
