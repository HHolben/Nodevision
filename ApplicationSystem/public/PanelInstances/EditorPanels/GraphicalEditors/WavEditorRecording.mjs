// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavEditorRecording.mjs
// This module binds one simulated WAV recording controller and revision-aware document to the owning sound editor lifecycle.

import { createWavRecordingDocument } from '/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createSimulatedRecordingController } from '/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.mjs';
import { createReviewedRecordingController } from '/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { normalizeNotebookFilePath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { toBase64FromBlob } from './SoundRecordingHelpers.mjs';
import { createWavRecordingControls } from './WavRecordingControls.mjs';
import { importReleasedWav } from './WavReleasedImport.mjs';
import { createWavImportedManifest } from './WavImportedManifest.mjs';
import { activeWavRecording, registerWavRecording } from './WavRecordingRegistry.mjs';
import { observeRecordingSource } from '/PanelInstances/Common/Waveform/Wav/RecordingSourceInvalidation.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { parseWavFormat } from '/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';

export function createWavEditorRecording({ filePath, panel, recordButton, hint, status, audio, updateWaveform, replacement, recordingSelection, recordingEnvironment, activateSave = () => {}, stopPlayback = () => {} }) {
  let doc, controller, controllerKey, scopeMetadata, scopeOptions, disposed = false, loadId = 0, objectUrl, lastStatus = 0, startedAt = 0, diskRevision, replacementSaving = false, documentLoadError = '', playbackSource;
  const shellOrigin = (() => { try { const here = new URL(window.location.href), value = here.searchParams.get('nodevisionShell'), shell = new URL(value); return window.parent !== window && shell.protocol === 'http:' && shell.hostname === here.hostname && shell.port && shell.origin === value && shell.origin !== here.origin ? shell.origin : ''; } catch { return ''; } })();
  const shellDirtyOwner = shellOrigin ? crypto.randomUUID() : ''; let lastShellDirty, draftErrorShown = false;
  const publishShellDirty = value => {
    if (!shellDirtyOwner || value === lastShellDirty) return;
    lastShellDirty = value; window.parent.postMessage({ type:'nodevision-shell-dirty-owner', id:shellDirtyOwner, dirty:value }, shellOrigin);
  };
  recordButton.disabled = true;
  panel.dataset.nvWavEditor = '';
  const dirty = () => Boolean(doc?.isDirty || replacementSaving || (controller && controller.state !== 'idle'));
  const ownerActive = () => (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel)) && (!window.activeCell || window.activeCell.contains?.(panel) || activeWavRecording() === api);
  const sync = () => {
    publishShellDirty(dirty());
    replacement.input.disabled = replacement.clearButton.disabled = dirty();
    if (ownerActive()) window.NodevisionState.fileIsDirty = dirty();
    const kind = importedManifest.kind(doc);
    controls.setManifestStatus(kind ? `A${kind === 'import' ? 'n imported' : kind === 'scope' ? ' scope' : ' microphone'} acquisition manifest is available for this WAV revision; its contents are not authenticated.` : 'No imported acquisition manifest is associated with this WAV revision.');
  };
  const reportError = error => { if (!disposed) { status.textContent = error?.message || String(error); controls.setStatus(status.textContent); sync(); } };
  const preview = () => {
    const previous = objectUrl, previousSource = audio.getAttribute('src'), next = URL.createObjectURL(new Blob([doc.snapshot()], { type: 'audio/wav' }));
    try { audio.pause(); audio.src = next; Promise.resolve(updateWaveform(next)).catch(error => { if (!disposed && objectUrl === next) reportError(new Error(`WAV preview could not be updated: ${error?.message || error}`)); }); }
    catch (error) { URL.revokeObjectURL(next); try { if (previousSource === null) audio.removeAttribute('src'); else audio.setAttribute('src', previousSource); } catch {} throw error; }
    objectUrl = next; if (previous) URL.revokeObjectURL(previous);
  };
  const canImport = () => !disposed && Boolean(doc) && !documentLoadError && !doc.isSaving && !replacementSaving && !replacement.hasSelection() && controller?.state === 'idle' && ownerActive();
  const importedManifest = createWavImportedManifest({ getDocument: () => doc, canExport: canImport });
  const actions = {
    documentReady() { return Boolean(doc) && !documentLoadError; },
    documentStatus() { return documentLoadError ? `Recording unavailable: ${documentLoadError}` : 'Loading the WAV document for recording…'; },
    instrumentOwner() {
      if (!canImport()) throw Error('Return to the intended WAV editor and finish any pending edit before inspecting the instrument.');
      const owner = doc, revision = owner.revision;
      return { documentId: owner.id, documentRevision: revision, valid: () => !disposed && doc === owner && owner.revision === revision && canImport() };
    },
    publish(fields, reportFailure = false) {
      if (!shellOrigin || disposed) return;
      const selected = recordingSelection.snapshot(), profile = recordingEnvironment.resolve(selected.source, selected.instanceId);
      let draft = null, reason = '';
      if (documentLoadError) reason = 'The WAV document is unavailable for recording. Check the WAV editor status.';
      else if (!doc) reason = 'Wait for the WAV document to finish loading or saving.';
      else if (controls.box.hidden) reason = 'Open the WAV editor and its Record Signal controls.';
      else if (activeWavRecording() !== api || !ownerActive()) reason = 'Return to the intended WAV editor and open Record Signal.';
      else if (!profile?.embedded) reason = 'Select and authorize a microphone in the WAV editor.';
      else if (doc.isSaving || replacementSaving) reason = 'Wait for the WAV document to finish loading or saving.';
      else if (replacement.hasSelection() || controller?.state !== 'idle') reason = 'Apply or discard the current recording and clear any selected replacement.';
      else if (!canImport() || activeWavRecording() !== api) reason = 'Return to the intended WAV editor and open Record Signal.';
      else draft = {
        documentId: doc.id, revision: doc.revision, sampleRate: Number(fields.rate.value), duration: Number(fields.duration.value),
        channels: selected.channels.length, mode: fields.mode.value, startFrame: Math.round(Number(fields.start.value) * doc.format.sampleRate), destination: Number(fields.destination.value) - 1,
      };
      if (reportFailure || draftErrorShown) {
        if (reason) { controls.setStatus(reason); draftErrorShown = true; }
        else if (draftErrorShown) { controls.setStatus('Microphone authorized. Set the recording options, then choose Review recording and Continue to microphone.'); draftErrorShown = false; }
      }
      window.parent.postMessage({ type: 'nodevision-shell-recording-draft', draft, reason }, shellOrigin);
    },
    openToolbar() { api.openToolbar(); },
    async close() { if (controller?.state !== 'idle') return; if (document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls.box) { const toolbar = await import('/panels/createToolbar.mjs'); if (!disposed && controller?.state === 'idle') toolbar.hideToolbarSubToolbar('Record Signal'); } else controls.hide(); },
    open(fields) { if (doc) { fields.rate.value = String(doc.format.sampleRate); fields.start.value = String(Math.min(audio.currentTime || 0, doc.format.frames / doc.format.sampleRate)); } },
    prepareOpen(fields) { if (doc && controller?.state === 'idle' && fields.mode.value === 'overwrite') fields.start.value = String(Math.min(audio.currentTime || 0, doc.format.frames / doc.format.sampleRate)); },
    async start(fields) {
      try {
        stopPlayback();
        if (!doc || documentLoadError) throw new Error(actions.documentStatus());
        if (replacement.hasSelection()) throw new Error('Save the selected replacement or choose Clear replacement in the WAV editor before recording.');
        const selected = recordingSelection.snapshot();
        if (!selected.source) throw new Error('Select an available recording input.');
        const profile = recordingEnvironment.resolve(selected.source, selected.instanceId);
        if (!profile || !['built-in', 'reviewed'].includes(profile.mode)) throw new Error('The selected recording input has no approved acquisition adapter.');
        const owner = doc, revision = doc.revision;
        audio.pause(); const f = doc.format;
        const settings = { sampleRate: Number(fields.rate.value), duration: Number(fields.duration.value), channels: Number(fields.channels.value),
          destination: Number(fields.destination.value) - 1, mode: fields.mode.value, startFrame: Math.round(Number(fields.start.value) * f.sampleRate),
          shape: fields.shape.value, frequency: Number(fields.frequency.value), amplitude: Number(fields.amplitude.value), source: selected.source, sourceInstanceId: selected.instanceId, selectedChannels: selected.channels,
          unitsPerFullScale: Number(fields.scopeScale.value), rateMode: fields.scopeRateMode.value, adoptSampleRate: fields.wavRate.value === 'adopt' };
        scopeMetadata = null; scopeOptions = profile.kind === 'scope' || profile.kind === 'microphone' ? { mode: settings.mode, destination: settings.destination, channels: [...selected.channels] } : null;
        const nextControllerKey = `${profile.mode}:${selected.instanceId}:${profile.recordingSessionKey ?? ''}`;
        if (controllerKey !== nextControllerKey) {
          controller?.dispose(); controllerKey = nextControllerKey;
          controller = profile.mode === 'built-in' ? makeSimulatedController() : createReviewedRecordingController(doc, { provider: profile.createProvider(selected, doc),
            onChange: onRecordingChange, onSamples: batch => controls.appendSamples(batch), onMetadata: metadata => { scopeMetadata = metadata; } });
        }
        if (profile.mode === 'reviewed') {
          if (typeof profile.configure !== 'function') throw Error('The trusted provider has no reviewed configuration.');
          const reviewedSettings = profile.configure(settings, selected); let description = controller.prepare(reviewedSettings);
          if (description && typeof description.then === 'function') { controls.setState('preparing'); controls.setStatus('Preparing trusted acquisition…'); description = await description; }
          if (disposed || doc !== owner || doc.revision !== revision || recordingSelection.snapshot().generation !== selected.generation) { if (!disposed) await controller.cancel(); throw Error('The WAV editor or recording source changed during acquisition preparation.'); }
          const prompt = `Review acquisition\nDevice: ${description.device}\nChannels: ${description.channels.join(', ')}\nRate: ${description.sampleRate} Hz\nFrames: ${description.maxFrames}\nUnit: ${description.unit}\nWAV rate: ${reviewedSettings.adoptSampleRate ? `adopt ${reviewedSettings.sampleRate} Hz for this empty WAV on Apply` : `keep ${f.sampleRate} Hz`}${profile.kind === 'scope' ? `\nVoltage full scale: ±${reviewedSettings.unitsPerFullScale} V; timing: ${reviewedSettings.rateMode}` : ''}\nAccess: ${description.access}; authorization: ${description.lifetime}\nStart this acquisition?`;
          // The embedded microphone surface performs its own direct, trusted
          // acquisition review after the workspace submits this proposal.
          if (!profile.embedded && !await confirmWorkspace(prompt, { title: 'Review acquisition', confirmText: 'Start acquisition' })) { if (disposed) return; const cleanup = controller.deny(); if (cleanup && typeof cleanup.then === 'function') { controls.setState('cancelling'); await cleanup; if (!disposed) controls.setState('idle'); } if (!disposed) controls.setStatus('Acquisition declined.'); return; }
          if (disposed) return;
          if (doc !== owner || doc.revision !== revision || recordingSelection.snapshot().generation !== selected.generation || !ownerActive()) { await controller.cancel(); throw new Error('The WAV editor or recording source changed during acquisition review.'); }
          startedAt = Date.now(); controls.startPreview(reviewedSettings); await controller.approve();
        } else {
          if (!await confirmWorkspace(`Start a simulated ${profile.kind === 'scope' ? 'oscilloscope' : 'function generator'} acquisition? No physical device will be accessed. The samples will require review before applying.`, { title: 'Start simulated acquisition', confirmText: 'Start' })) { if (!disposed) controls.setStatus('Simulated acquisition declined.'); return; }
          if (!canImport() || doc !== owner || doc.revision !== revision || recordingSelection.snapshot().generation !== selected.generation) throw new Error('The WAV editor or recording source changed during acquisition review.');
          startedAt = Date.now(); controls.startPreview(settings); await controller.start(settings);
        }
        sync();
      } catch (error) { if (!disposed) { controls.clearPreview(); controls.setState(controller?.state || 'idle'); reportError(error); } }
    },
    async stop() { try { await controller.stop(); } catch (error) { reportError(error); } },
    async apply() { const current = controller, owner = doc, revision = doc?.revision, selection = recordingSelection.snapshot(); try {
      stopPlayback();
      const verification = current?.verifyAuthorization?.();
      if (verification) {
        controls.setState('verifying'); controls.setStatus('Verifying acquisition authorization…'); await verification;
        if (disposed || controller !== current || doc !== owner || doc.revision !== revision || recordingSelection.snapshot().generation !== selection.generation) throw Error('The WAV editor or recording source changed before Apply.');
      }
      const isScope = scopeMetadata && scopeMetadata.kind !== 'nodevision.microphone-wav-acquisition';
      const history = isScope ? importedManifest.prepareScope(doc) : null, edit = current.apply();
      if (scopeMetadata && isScope) importedManifest.setScope(doc, { ...scopeMetadata, placement: scopeOptions.mode, startFrame: edit.startFrame, endFrame: edit.endFrame, channelMapping: scopeOptions.channels.map((_, source) => ({ source, destination: scopeOptions.destination + source })), ...history });
      else if (scopeMetadata) importedManifest.setAcquisition(doc, { ...scopeMetadata, placement: scopeOptions.mode, startFrame: edit.startFrame, endFrame: edit.endFrame, channelMapping: scopeOptions.channels.map((_, source) => ({ source, destination: scopeOptions.destination + source })) });
      scopeMetadata = scopeOptions = null;
      sync(); try { preview(); } catch (error) { throw new Error(`Recording applied, but preview could not be updated: ${error.message}`); }
    } catch (error) { reportError(error); } finally { if (!disposed && current === controller) controls.setState(controller.state); } },
    async cancel() { try { await controller.cancel(); scopeMetadata = scopeOptions = null; controls.clearPreview(); sync(); } catch (error) { reportError(error); } },
    undo() { try { stopPlayback(); if (doc.undo()) preview(); sync(); } catch (error) { reportError(error); } },
    redo() { try { stopPlayback(); if (doc.redo()) preview(); sync(); } catch (error) { reportError(error); } },
    async import(event, fields) { try { stopPlayback(); const owner = doc, changed = await importReleasedWav({ event, fields, getDocument: () => doc, canImport, onCommitted: importedManifest.set }); if (changed && !disposed && doc === owner) { sync(); try { preview(); } catch (error) { throw new Error(`WAV imported, but preview could not be updated: ${error.message}`); } controls.setStatus(`Released WAV imported as an undoable edit.${changed.sourceManifest ? ' Export the destination manifest before further edits or closing.' : ''}`); } } catch (error) { reportError(error); } },
    async attachManifest(event) { try { if (await importedManifest.attach(event)) { sync(); controls.setStatus(`Matching ${importedManifest.kind(doc) === 'scope' ? 'scope' : importedManifest.kind(doc) === 'acquisition' ? 'microphone' : 'imported'} acquisition manifest attached to this revision; its contents are not authenticated.`); } } catch (error) { reportError(error); } },
    async exportManifest(event) { try { if (await importedManifest.export(event)) controls.setStatus(`${importedManifest.kind(doc) === 'scope' ? 'Scope' : importedManifest.kind(doc) === 'acquisition' ? 'Microphone' : 'Imported'} acquisition manifest exported for this WAV.`); } catch (error) { reportError(error); } }
  };
  const controls = createWavRecordingControls(panel, recordButton, actions, recordingSelection, recordingEnvironment); controls.setState('idle');
  const shellMessage = event => {
    if (!shellOrigin || event.source !== window.parent || event.origin !== shellOrigin || disposed) return;
    const active = activeWavRecording();
    if (event.data?.type === 'nodevision-microphone-draft-needed') {
      // A visible toolbar can explain why it is not the active owner, but only
      // the unique visible toolbar may answer to avoid competing editors.
      const visible = [...document.querySelectorAll('[data-wav-recording="controls"]:not([hidden])')].filter(box => box.getClientRects().length);
      if (visible.length === 1 ? visible[0] === controls.box : active === api) actions.publish(controls.fields, true);
    }
    if (event.data?.type === 'nodevision-microphone-record-request' && active === api && canImport() && !controls.box.hidden && !controls.buttons.start.disabled && recordingEnvironment.resolve(recordingSelection.snapshot().source, recordingSelection.snapshot().instanceId)?.embedded) void actions.start(controls.fields);
  };
  if (shellOrigin) window.addEventListener('message', shellMessage);
  const unsubscribeSelection = observeRecordingSource(recordingSelection, { controller: () => controller, cancel: actions.cancel, status: controls.setStatus, disposed: () => disposed });
  function onRecordingChange(update) {
    if (disposed) return;
    const now = Date.now();
    if (update.state !== 'recording' || now - lastStatus >= 100) {
      lastStatus = now; const rate = Number(controls.fields.rate.value) || 1, elapsed = startedAt ? `${((now - startedAt) / 1000).toFixed(2)} s elapsed` : '';
      controls.setStatus(update.state === 'recording' ? `Acquisition: ${update.reason ? `${update.reason} · ` : ''}${update.frames} samples per channel · ${(update.frames / rate).toFixed(2)} s of signal · ${elapsed}` : `${update.state}: ${update.reason || ''}${update.frames ? ` · ${update.frames} samples per channel · ${(update.frames / rate).toFixed(2)} s of signal · ${elapsed}` : ''}`);
    }
    controls.setState(update.state); sync();
  }
  function makeSimulatedController() { return createSimulatedRecordingController(doc, { onChange: onRecordingChange, onSamples: batch => controls.appendSamples(batch), onScopeMetadata: metadata => { scopeMetadata = metadata; } }); }
  async function reload() {
    if (disposed) return;
    if (dirty()) throw new Error('Apply or save the WAV changes before reloading');
    stopPlayback(); playbackSource = null;
    const current = ++loadId; recordButton.disabled = true; documentLoadError = '';
    controller?.dispose(); controller = null; doc?.dispose(); doc = null; diskRevision = undefined;
    if (objectUrl) { if (audio.src === objectUrl) { audio.pause(); audio.removeAttribute('src'); audio.load(); } URL.revokeObjectURL(objectUrl); objectUrl = undefined; }
    controls.setState('idle'); sync();
    try {
      const response = await fetch(toNotebookAssetUrl(normalizeNotebookFilePath(filePath)), { cache: 'no-store' });
      if (!response.ok) throw new Error(`WAV document load failed (HTTP ${response.status})`);
      const bytes = await response.arrayBuffer(), revision = await documentRevision(bytes);
      if (disposed || current !== loadId) return;
      diskRevision = revision;
      const format = parseWavFormat(bytes);
      playbackSource = { bytes, revision:`disk-${current}`, format:{ sampleRate:format.rate, channels:format.channels, frames:format.frames } };
      const next = createWavRecordingDocument({ id: filePath, bytes, diskRevision: revision });
      controller?.dispose(); doc?.dispose(); doc = next;
      controller = makeSimulatedController(); controllerKey = null;
      controls.resetDefaults();
      hint.textContent = 'Recording inputs available. Refresh inputs to check browser microphones and the protected handoff. You can also use the virtual input or import an explicitly exported PCM16 WAV segment.';
      recordButton.disabled = false; preview(); controls.setState(controller.state); sync();
    } catch (error) { if (!disposed && current === loadId) { documentLoadError = String(error?.message || error); if (playbackSource && !audio.getAttribute('src')) { audio.src = toNotebookAssetUrl(normalizeNotebookFilePath(filePath)); void updateWaveform(audio.src); } hint.textContent = actions.documentStatus(); recordButton.disabled = true; controls.setState('idle'); } }
  }
  async function save(path = filePath) {
    if (!doc || !sameDocumentPath(path, filePath)) throw new Error('WAV recording can only save its owning document');
    if (replacementSaving) throw new Error('A WAV replacement save is already in progress');
    if (controller?.state !== 'idle') throw new Error('Apply or discard the recording before saving');
    const owner = doc, ownerRevision = doc.revision;
    const saved = await owner.save(async ({ bytes, expected }) => {
      const [content, revision] = await Promise.all([toBase64FromBlob(new Blob([bytes], { type: 'audio/wav' })), documentRevision(bytes)]);
      const result = await saveDocumentRevision({ path: filePath, content, encoding: 'base64', mimeType: 'audio/wav' }, expected, { canInteract: () => !disposed && doc === owner && doc.revision === ownerRevision });
      if (result.savedCopy || result.reloaded || result.notSaved) throw new Error('Original WAV was not saved; edits remain open');
      if (!disposed) diskRevision = revision;
      return { diskRevision: revision };
    });
    if (!disposed) { sync(); status.textContent = saved ? 'WAV recording saved.' : 'A newer WAV edit remains unsaved.'; }
    return saved;
  }
  async function saveReplacement(path, selected) {
    if (disposed || !sameDocumentPath(path, filePath) || !diskRevision) throw new Error('WAV replacement requires the loaded document revision');
    if (dirty()) throw new Error('Finish the current WAV edit or save before replacing the document');
    const owner = doc, ownerRevision = doc.revision; replacementSaving = true; sync();
    try {
      const result = await saveDocumentRevision({ path: filePath, content: selected.base64, encoding: 'base64', mimeType: selected.mime }, diskRevision, { canInteract: () => !disposed && doc === owner && doc.revision === ownerRevision });
      if (result.savedCopy || result.reloaded || result.notSaved) throw new Error('Original WAV was not replaced; selection remains open');
    } finally { replacementSaving = false; if (!disposed) sync(); }
    if (!disposed) { replacement.clearIfCurrent(selected.revision); await reload(); status.textContent = 'WAV replacement saved.'; }
  }
  const blockPlayback = () => { if (controller?.state === 'recording') { audio.pause(); controls.setStatus('Playback is unavailable during recording.'); } };
  audio.addEventListener('play', blockPlayback);
  const api = { filePath, isDirty: dirty, isSaving: () => Boolean(doc?.isSaving || replacementSaving), canSave: () => Boolean(doc), save, saveReplacement, reload,
    playbackSnapshot() { if (disposed || replacement.hasSelection() || !ownerActive() || (doc && controller?.state !== 'idle') || (!doc && !playbackSource)) throw Error('The WAV editor is not ready for playback. Finish recording or replacement first.'); return doc ? { id:filePath, bytes: doc.snapshot(), format: doc.format, revision: doc.revision, measurement:importedManifest.kind(doc) === 'scope' } : { id:filePath, ...playbackSource, bytes:playbackSource.bytes.slice(0), measurement:false }; },
    playbackValid(revision) { return !disposed && (doc ? doc.revision === revision && controller?.state === 'idle' : playbackSource?.revision === revision) && !replacement.hasSelection() && ownerActive(); },
    playbackScopeSource() { return controls.scopeOutputSource(); },
    editorCell() { return panel.closest('.panel-cell'); },
    openToolbar() { if (disposed) return; controls.prepareOpen(); if (activeWavRecording() !== api || !document.querySelector('#sub-toolbar')) { controls.show(); return; } window.dispatchEvent(new CustomEvent('nv-show-subtoolbar', { detail: { heading: 'Record Signal', force: true, toggle: false } })); },
    mountToolbar(host) { return controls.mount(host); },
    activate() { if (!disposed) { activateSave(); sync(); } },
    deactivate() { stopPlayback(); audio.pause(); if (controller?.state === 'recording') controller.stop().catch(reportError); },
    dispose() { if (disposed) return; if (shellOrigin) window.parent.postMessage({ type: 'nodevision-shell-recording-draft', draft: null }, shellOrigin); publishShellDirty(false); disposed = true; window.removeEventListener('message', shellMessage); unsubscribeSelection(); unregister(); loadId++; controller?.dispose(); doc?.dispose(); audio.removeEventListener('play', blockPlayback); controls.dispose(); if (objectUrl) URL.revokeObjectURL(objectUrl); delete panel.__nvWavApi; } };
  const unregister = registerWavRecording(panel, filePath, api);
  panel.__nvWavApi = api; reload(); return api;
}
