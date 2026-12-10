// Nodevision/ApplicationSystem/Instrumentation/client/entry.mjs
// This module owns protected recording controls, reviewed source selection, and the in-memory WAV document.

import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { drawWavDocument } from './WavDocumentDisplay.mjs';
import { createSimulatedInstrumentSource } from './SimulatedInstrumentSource.mjs';
import { createSimulatedScopePanel } from './SimulatedScopePanel.mjs';
import { createFunctionGeneratorPanel } from './FunctionGeneratorPanel.mjs';
import { createVirtualSettingsUi } from './VirtualSettingsUi.mjs';
import { showMicrophoneConfiguration } from './MicrophoneConfigurationView.mjs';
import { createProtectedRecordingUi } from './ProtectedRecordingUi.mjs';
import { createVirtualControlsPanel } from './VirtualControlsPanel.mjs';
import { createDeviceManagerView } from './DeviceManagerView.mjs';
import { createScopeWavUi } from './ScopeWavUi.mjs';
import { createLiveRecordingPreview } from './LiveRecordingPreview.mjs';
import { refreshRecordingDevices, checkRecordingSource, initializeRecordingEnrollment, watchPortAudioDevices } from './RecordingDeviceRefresh.mjs';
import { createScopeRecordingSession } from './ScopeRecordingSession.mjs';
import { createWavCaretControls } from './WavCaretControls.mjs';
import { createProtectedRecordingInventory } from './ProtectedRecordingInventory.mjs';
import { createProtectedMicrophoneSelection, invalidateProtectedMicrophone } from './ProtectedMicrophoneSelection.mjs';
import { createMicrophoneManifestUi } from './MicrophoneManifestUi.mjs';
import { createPortAudioSurfaceProvider } from './PortAudioSurfaceProvider.mjs';

const el = id => document.getElementById(id), service = createApplicationDeviceService(window);
const authority = service.trusted.permissionAdmin, session = authority.createSession('Protected instrumentation window');
const inventory = createProtectedRecordingInventory({ service, authority, session, document, isDisposed: () => disposed }), recordingCatalog = inventory.catalog;
let principal = authority.createPrincipal(session, 'Protected WAV recorder');
const source = createSimulatedInstrumentSource(service);
const portAudioSurface = createPortAudioSurfaceProvider({ service, document });
const stopPortAudioWatch = watchPortAudioDevices(document, portAudioSurface);
const generatorPanel = createFunctionGeneratorPanel(service, document);
const scopePanel = createSimulatedScopePanel(service, document, generatorPanel, () => { if (scopePlan) clearPlayback(); }), livePreview = createLiveRecordingPreview(document);
const virtualControls = createVirtualControlsPanel(service, document, generatorPanel.amplitudeEndpoint);
createVirtualSettingsUi(document);
let wav, controller, disposed = false, epoch = 0, review, approvedSession, settings, playbackUrl, playbackKind, cleanupStatus = 'not-started', forwardUpdate = () => {};
let preparing = false, closing = false, microphoneBinding, microphoneAdapter, persistence, scopePlan, microphoneSelection;
const canUseMicrophone = () => document.featurePolicy?.allowsFeature('microphone') === true;
const deviceManager = createDeviceManagerView(service, document, canUseMicrophone);
el('launch-notice').textContent = canUseMicrophone() ? 'Experimental protected surface · Microphone access requires explicit discovery and recording approvals.' : 'Experimental protected surface · Simulation only · Physical devices are disabled.';
el('deployment-status').textContent = canUseMicrophone() ? 'Microphone requests are permitted in this window. A separately accepted protected deployment and explicit device approvals are required for physical recording.' : 'Microphone requests are disabled in this window. Physical recording requires an independently accepted protected deployment and explicit device approvals.';

function status(value) { el('status').textContent = value; }
function clearPlayback() {
  const audio = el('playback'); audio.pause(); audio.removeAttribute('src'); audio.load();
  if (playbackUrl) URL.revokeObjectURL(playbackUrl); playbackUrl = undefined; playbackKind = undefined;
}
function waveform() { drawWavDocument(document, wav); scopeUi.refresh(); microphoneManifest.refresh(); }
function replaceDocument(bytes, identity = null) {
  const next = createWavRecordingDocument({ id: identity?.id || 'protected-memory', bytes, diskRevision: identity?.diskRevision || 'memory-only' });
  scopePlan = null; clearPlayback(); livePreview.clear(); review?.dispose(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; controller?.dispose(); wav?.dispose(); epoch++; wav = next;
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
function emptyWav(channels = 1, sampleRate = 48000) { return encodeWav({ sampleRate, channels: Array.from({ length: channels }, () => new Float32Array(0)) }); }
const scopeUi = createScopeWavUi({ document, scopePanel, getWav: () => wav, ready: () => !preparing && !closing && controller.state === 'idle' && review?.state !== 'pending', clearPlayback, waveform, status, run });
const microphoneManifest = createMicrophoneManifestUi({ document, getWav: () => wav, ready: () => !preparing && !closing && controller.state === 'idle' && review?.state !== 'pending', status, run });
persistence = createProtectedRecordingUi({ document, getDocument: () => wav, canReplace: allowReplacement, ready: () => !preparing && !closing && controller.state === 'idle' && review?.state !== 'pending', replace: replaceDocument, redraw: waveform, status, run });

createWavCaretControls({ document, getWav: () => wav, blocked: () => preparing || closing || wav.isSaving || controller.state !== 'idle' || review?.state === 'pending', waveform, run });
const refreshDevices = () => refreshRecordingDevices({ service, catalog: recordingCatalog, document, deviceManager, canUseMicrophone, status, portAudioSurface });
const canEnroll = () => !preparing && !closing && controller?.state === 'idle' && review?.state !== 'pending';
const enrollment = initializeRecordingEnrollment({ service, document, session, status, refreshDevices, canUseMicrophone, canEnroll, run });
el('record').addEventListener('click', run(async event => {
  if (preparing || closing || enrollment.pending || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.');
  clearPlayback();
  const selection = el('device-select').value, portAudio = selection.startsWith('portaudio:'), physical = selection.startsWith('browser:') || portAudio, originalEpoch = epoch, revision = wav.revision;
  if (!selection) throw new Error('The selected input is no longer available; select an input explicitly.');
  if (selection === 'scope-capture') {
    if (!event.isTrusted) throw Error('Staging a scope capture requires a direct user action.');
    const plan = scopeUi.prepare(), recording = plan.converted.recording;
    settings = { sampleRate: recording.sampleRate, duration: recording.channels[0].length / recording.sampleRate, channels: recording.channels.length, destination: plan.destination, mode: plan.mode, startFrame: plan.startFrame, physical: false, source: `Reviewed simulated scope capture · ${plan.capture.source} · ${plan.capture.waves.map(wave => wave.channel).join(', ')} · ${plan.converted.metadata.sourceSampleRate} Hz · V · first WAV channel ${plan.destination + 1}` };
    scopePlan = plan; approvedSession = createScopeRecordingSession(recording, value => forwardUpdate(value)); livePreview.clear();
    try { await controller.start(settings); } catch (error) { scopePlan = null; approvedSession = null; throw error; }
    return;
  }
  scopePlan = null;
  checkRecordingSource({ portAudio, physical, portAudioSurface, canUseMicrophone });
  review?.dispose(); microphoneBinding?.dispose(); microphoneSelection?.dispose(); microphoneSelection = null; microphoneBinding = null; microphoneAdapter = null;
  authority.disposePrincipal(principal); principal = authority.createPrincipal(session, 'Protected WAV recorder');
  const rate = physical ? Number(el('mic-rate').value) : wav.format.sampleRate, choice = el('mic-channels').value, mix = physical && ['stereo-mono', 'stereo-left', 'stereo-right'].includes(choice), channels = physical ? (mix ? 2 : Number(choice)) : 1;
  const destination = Number(el('destination-channel').value) - 1, duration = physical ? Number(el('mic-duration').value) : 0.5, maxFrames = Math.round(rate * duration);
  if (!Number.isSafeInteger(rate) || rate < (physical ? 8000 : 880) || rate > (physical ? 192000 : 768000) || ![1, 2].includes(channels) || !Number.isSafeInteger(destination) || destination < 0 || destination + (mix ? 1 : channels) > wav.format.channels || !Number.isFinite(duration) || duration <= 0 || duration > 120 || !Number.isSafeInteger(maxFrames) || maxFrames < 1 || maxFrames * channels > 4000000) throw new Error('Choose matching microphone and WAV channels, rate and capacity within the recording limit.');
  const startFrame = wav.caret, projected = Math.round(maxFrames * wav.format.sampleRate / rate), finalFrames = Math.max(wav.format.frames, (el('placement').value === 'append' ? wav.format.frames : startFrame) + projected);
  if (rate / wav.format.sampleRate > 16 || rate / wav.format.sampleRate < 1 / 16 || !projected || projected * wav.format.channels > 4000000 || finalFrames * wav.format.channels * 2 + wav.byteLength - wav.format.frames * wav.format.channels * 2 > 64 * 1024 * 1024) throw new Error('The selected capture exceeds the WAV conversion or size limit.');
  settings = { sampleRate: rate, duration, channels, destination, mode: el('placement').value, startFrame, physical, channelMix: choice === 'stereo-mono' && mix ? 'stereo-average' : mix ? choice : 'none', source: physical ? 'Microphone' : 'Simulated input' };
  let channelIds = [source.channelId], adapter = source.createAdapter(), runtimeId = source.runtimeId;
  if (physical) {
    showMicrophoneConfiguration(el('mic-configuration'), null);
    const processing = { echoCancellation: el('mic-echo').checked, noiseSuppression: el('mic-noise').checked, autoGainControl: el('mic-gain').checked }, graphMode = el('mic-silent-warmup').checked ? 'silent-warmup' : 'standard';
    settings.processing = processing; settings.graphMode = graphMode;
    preparing = true; status('Preparing the selected microphone and checking its current endpoint.');
    try {
      const selectedRuntime = selection.slice((portAudio ? 'portaudio:' : 'browser:').length);
      const prepared = portAudio ? await portAudioSurface.prepare(selectedRuntime, channels) : await enrollment.prepare(selectedRuntime, channels, processing, graphMode);
      if (disposed || epoch !== originalEpoch || wav.revision !== revision || selection !== el('device-select').value || controller.state !== 'idle') { prepared.binding.dispose(); throw new Error('The document or microphone selection changed during preparation.'); }
      microphoneBinding = prepared.binding; microphoneAdapter = adapter = prepared.adapter; channelIds = prepared.channelIds; runtimeId = selectedRuntime; settings.source = `${portAudio && portAudioSurface.simulatedOnly ? 'Simulated PortAudio test input' : 'Microphone'}: ${prepared.binding.selection.label}${!portAudio && graphMode === 'silent-warmup' ? ' · no-output sink, at least 100 ms warmup' : ''}`;
      const ownedSettings = settings;
      microphoneSelection = createProtectedMicrophoneSelection({ catalog: portAudio ? portAudioSurface.catalog : recordingCatalog, binding: prepared.binding, runtimeId, channelIds,
        isCurrent: owner => !disposed && settings === ownedSettings && microphoneSelection === owner,
        invalidate: owner => invalidateProtectedMicrophone({ document, controller, livePreview, clearPlayback, status,
          revoke: () => review?.revoke(), setClosing: value => { closing = value; }, getCleanupStatus: () => cleanupStatus,
          release: () => { review?.dispose(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; owner.dispose(); microphoneSelection = null; } }) });
    } catch (error) { microphoneSelection?.dispose(); microphoneSelection = null; microphoneBinding?.dispose(); microphoneBinding = null; throw error; }
    finally { preparing = false; }
  }
  const configuration = { sampleRate: rate, channelIds, unit: 'normalized', mode: 'finite', maxFrames, encoding: 'float32' };
  const previewToken = livePreview.start({ channels, sampleRate: rate, maxFrames });
  review = service.trusted.prepareAcquisitionReview({ principal, runtimeId, configuration, adapter, onUpdate: value => { if (['faulted', 'cancelled', 'disposed'].includes(value.state)) livePreview.clear(previewToken); forwardUpdate(value); }, onSamples: batch => livePreview.append(batch, previewToken) });
  const info = review.description, processing = info.processing ? ` · requested processing ${JSON.stringify(info.processing)}` : '', graph = info.graph?.mode === 'silent-warmup' ? ` · experimental no-output sink; at least the first ${info.graph.warmupMs} ms discarded before recording; underruns can occur after warmup and continuity is not guaranteed` : '';
  el('review-details').textContent = `${info.consumer} · ${info.device} · ${info.operation} · ${info.channels.join(', ')} · ${info.sampleRate} Hz requested · ${info.durationSeconds} seconds capacity · ${info.unit} · ${info.lifetime} · target WAV ${wav.format.sampleRate} Hz, ${wav.format.channels} channel(s) · ${settings.mode === 'append' ? 'append at end' : `overwrite from frame ${settings.startFrame}`} · first destination channel ${settings.destination + 1}${rate !== wav.format.sampleRate ? ' (sample-rate conversion)' : ''}${settings.channelMix === 'stereo-average' ? ' · stereo-to-mono: (left + right) / 2, applied after capture; opposite phases can cancel' : settings.channelMix === 'stereo-left' ? ' · capture stereo, apply first input channel only' : settings.channelMix === 'stereo-right' ? ' · capture stereo, apply second input channel only' : ''}${processing}${graph}${portAudio && portAudioSurface.simulatedOnly ? ' · simulated test input; no physical device is accessed.' : physical ? ' · browser authorization is separate; track settings may differ.' : ' · simulated source.'}`;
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
  review.decide('deny'); review = null; livePreview.clear(); microphoneBinding?.dispose(); microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; authority.disposePrincipal(principal); principal = authority.createPrincipal(session, 'Protected WAV recorder');
  el('review').close(); el('session-info').textContent = 'Acquisition: denied'; status('Acquisition denied.');
}));
el('review').addEventListener('close', () => {
  if (!el('review').open && review?.state === 'pending') { review.cancel(); review = null; livePreview.clear(); microphoneBinding?.dispose(); microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; el('session-info').textContent = 'Acquisition: cancelled'; status('Acquisition review cancelled.'); }
});
el('cancel-review').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Cancellation requires a direct user action.');
  if (el('review').open) el('review').close();
}));
el('revoke').addEventListener('click', run(async event => {
  if (!event.isTrusted) throw new Error('Revocation requires a direct user action.');
  if (!review || closing) throw new Error('No acquisition is available to revoke.');
  const currentReview = review, currentBinding = microphoneBinding; closing = true;
  try { currentReview.revoke(); clearPlayback(); livePreview.clear(); const pending = controller.cancel(); status('Revoking acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: revoking · cleanup pending'; await pending; if (review === currentReview) review = null; currentBinding?.dispose(); if (microphoneBinding === currentBinding) microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; }
  finally { closing = false; }
  if (el('review').open) el('review').close();
  const warning = ['adapter-stop-failed', 'timed-out'].includes(cleanupStatus) ? ` Cleanup ${cleanupStatus}; the device may still be in use.` : '';
  el('session-info').textContent = `Acquisition: revoked · cleanup ${cleanupStatus}`; status(`Acquisition revoked and pending samples discarded.${warning}`);
}));
el('stop').addEventListener('click', run(async () => { if (closing) throw new Error('Device cleanup is still pending.'); if (controller.state !== 'recording') throw new Error('No recording is active.'); closing = true; try { const pending = controller.stop(); status('Stopping acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: stopping · cleanup pending'; await pending; } finally { closing = false; } }));
el('apply').addEventListener('click', run(() => { if (scopePlan) scopeUi.assertCurrent(scopePlan); if (settings?.physical && (!microphoneBinding?.valid || !microphoneSelection?.snapshot().source)) throw Error('The microphone selection changed; the recording cannot be applied.'); const edit = controller.apply(), plan = scopePlan; if (settings?.physical) microphoneManifest.record(wav, settings, microphoneAdapter, microphoneBinding, edit, controller.frames); scopePlan = null; review?.dispose(); review = null; microphoneBinding?.dispose(); microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; if (plan) scopeUi.applied(plan, edit); else { clearPlayback(); waveform(); } }));
el('discard').addEventListener('click', run(async () => { if (closing) throw new Error('Device cleanup is still pending.'); const currentReview = review, currentBinding = microphoneBinding; closing = true; try { scopePlan = null; clearPlayback(); livePreview.clear(); const pending = controller.cancel(); status('Discarding acquisition; cleanup pending.'); el('session-info').textContent = 'Acquisition: discarding · cleanup pending'; await pending; if (el('status').textContent === 'Discarding acquisition; cleanup pending.') status('Recording discarded.'); currentReview?.dispose(); if (review === currentReview) review = null; currentBinding?.dispose(); if (microphoneBinding === currentBinding) microphoneBinding = null; microphoneSelection?.dispose(); microphoneSelection = null; } finally { closing = false; } }));
el('undo').addEventListener('click', run(() => { if (closing || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.'); if (wav.undo()) clearPlayback(); waveform(); }));
el('redo').addEventListener('click', run(() => { if (closing || controller.state !== 'idle' || review?.state === 'pending') throw new Error('Finish or discard the current recording first.'); if (wav.redo()) clearPlayback(); waveform(); }));
el('prepare-playback').addEventListener('click', run(event => {
  if (!event.isTrusted) throw new Error('Playback preparation requires a direct user action.');
  if (closing || !['idle', 'review'].includes(controller.state)) throw new Error('Finish the current acquisition first.');
  if (scopePlan) scopeUi.assertCurrent(scopePlan);
  const staged = controller.state === 'review', bytes = staged ? controller.preview() : wav.snapshot();
  clearPlayback(); playbackKind = staged ? 'staged' : 'wav'; playbackUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  el('playback').src = playbackUrl; status(staged ? 'Staged segment is ready for playback; the WAV remains unchanged.' : 'Playback is ready in this window.');
}));
el('play').addEventListener('click', run(async event => {
  if (!event.isTrusted) throw new Error('Playback requires a direct user action.');
  if (!playbackUrl || (playbackKind === 'staged' ? controller.state !== 'review' : controller.state !== 'idle')) throw new Error('Prepare the current recording for playback first.');
  if (scopePlan) scopeUi.assertCurrent(scopePlan);
  await el('playback').play(); status(playbackKind === 'staged' ? 'Playing the staged segment in this window.' : 'Playing the recording in this window.');
}));
el('pause').addEventListener('click', run(() => { el('playback').pause(); status('Playback paused.'); }));
el('new').addEventListener('click', run(() => { if (allowReplacement()) { const channels = Number(el('new-channels').value), rate = Number(el('new-rate').value); if (![1, 2].includes(channels) || !Number.isSafeInteger(rate) || rate < 1000 || rate > 768000) throw Error('Select mono or stereo and an integer WAV rate from 1,000 to 768,000 Hz.'); replaceDocument(emptyWav(channels, rate)); status('New in-memory WAV.'); } }));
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
  disposed = true; epoch++; clearPlayback(); review?.dispose(); microphoneBinding?.dispose(); microphoneSelection?.dispose(); inventory.dispose(); controller?.dispose(); wav?.dispose(); enrollment.dispose(); stopPortAudioWatch(); portAudioSurface?.dispose(); deviceManager.dispose(); virtualControls.dispose(); scopePanel.dispose(); generatorPanel.dispose(); authority.disposePrincipal(principal); authority.disposeSession(session); source.dispose(); service.dispose();
}, { once: true });
replaceDocument(emptyWav());
