// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavEditorRecording.mjs
// This module binds one simulated WAV recording controller and revision-aware document to the owning sound editor lifecycle.

import { createWavRecordingDocument } from '/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createSimulatedRecordingController } from '/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.mjs';
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { normalizeNotebookFilePath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { toBase64FromBlob } from './SoundRecordingHelpers.mjs';
import { createWavRecordingControls } from './WavRecordingControls.mjs';
import { importReleasedWav } from './WavReleasedImport.mjs';
import { createWavImportedManifest } from './WavImportedManifest.mjs';
import { activeWavRecording, registerWavRecording } from './WavRecordingRegistry.mjs';
import { observeRecordingSource } from '/PanelInstances/Common/Waveform/Wav/RecordingSourceInvalidation.mjs';
import { isBuiltInRecordingSource } from '/DeviceManagement/SimulatedRecordingSources.mjs';

export function createWavEditorRecording({ filePath, panel, recordButton, hint, status, audio, updateWaveform, replacement, recordingSelection, activateSave = () => {} }) {
  let doc, controller, scopeMetadata, scopeOptions, disposed = false, loadId = 0, objectUrl, lastStatus = 0, startedAt = 0, diskRevision, replacementSaving = false;
  recordButton.disabled = true;
  panel.dataset.nvWavEditor = '';
  const dirty = () => Boolean(doc?.isDirty || replacementSaving || (controller && controller.state !== 'idle'));
  const ownerActive = () => (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel)) && (!window.activeCell || window.activeCell.contains?.(panel) || activeWavRecording() === api);
  const sync = () => {
    replacement.input.disabled = replacement.clearButton.disabled = dirty();
    if (ownerActive()) window.NodevisionState.fileIsDirty = dirty();
    const kind = importedManifest.kind(doc);
    controls.setManifestStatus(kind ? `A${kind === 'import' ? 'n imported' : ' scope'} acquisition manifest is available for this WAV revision; its contents are not authenticated.` : 'No imported acquisition manifest is associated with this WAV revision.');
  };
  const reportError = error => { if (!disposed) { status.textContent = error?.message || String(error); controls.setStatus(status.textContent); sync(); } };
  const preview = () => {
    const previous = objectUrl, previousSource = audio.getAttribute('src'), next = URL.createObjectURL(new Blob([doc.snapshot()], { type: 'audio/wav' }));
    try { audio.pause(); audio.src = next; Promise.resolve(updateWaveform(next)).catch(error => { if (!disposed && objectUrl === next) reportError(new Error(`WAV preview could not be updated: ${error?.message || error}`)); }); }
    catch (error) { URL.revokeObjectURL(next); try { if (previousSource === null) audio.removeAttribute('src'); else audio.setAttribute('src', previousSource); } catch {} throw error; }
    objectUrl = next; if (previous) URL.revokeObjectURL(previous);
  };
  const canImport = () => !disposed && Boolean(doc) && !doc.isSaving && !replacementSaving && !replacement.hasSelection() && controller?.state === 'idle' && ownerActive();
  const importedManifest = createWavImportedManifest({ getDocument: () => doc, canExport: canImport });
  const actions = {
    openToolbar() { api.openToolbar(); },
    async close() { if (controller?.state !== 'idle') return; if (document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls.box) { const toolbar = await import('/panels/createToolbar.mjs'); if (!disposed && controller?.state === 'idle') toolbar.hideToolbarSubToolbar('Record Signal'); } else controls.hide(); },
    open(fields) { if (doc) { fields.rate.value = String(doc.format.sampleRate); fields.start.value = String(Math.min(audio.currentTime || 0, doc.format.frames / doc.format.sampleRate)); } },
    prepareOpen(fields) { if (doc && controller?.state === 'idle' && fields.mode.value === 'overwrite') fields.start.value = String(Math.min(audio.currentTime || 0, doc.format.frames / doc.format.sampleRate)); },
    async start(fields) {
      try {
        if (!doc || replacement.hasSelection()) throw new Error('Save or clear the selected replacement before recording');
        const selected = recordingSelection.snapshot();
        if (!selected.source) throw new Error('Select an available recording input.');
        if (!isBuiltInRecordingSource(selected.source, selected.instanceId)) throw new Error('The selected recording input has no approved acquisition adapter.');
        const owner = doc, revision = doc.revision;
        if (!window.confirm(`Start a simulated ${selected.source === 'scope' ? 'oscilloscope' : 'function generator'} acquisition? No physical device will be accessed. The samples will require review before applying.`)) { controls.setStatus('Simulated acquisition declined.'); return; }
        if (!canImport() || doc !== owner || doc.revision !== revision || recordingSelection.snapshot().generation !== selected.generation) throw new Error('The WAV editor or recording source changed during acquisition review.');
        audio.pause(); const f = doc.format;
        const settings = { sampleRate: Number(fields.rate.value), duration: Number(fields.duration.value), channels: Number(fields.channels.value),
          destination: Number(fields.destination.value) - 1, mode: fields.mode.value, startFrame: Math.round(Number(fields.start.value) * f.sampleRate),
          shape: fields.shape.value, frequency: Number(fields.frequency.value), amplitude: Number(fields.amplitude.value), source: selected.source, sourceInstanceId: selected.instanceId, selectedChannels: selected.channels,
          unitsPerFullScale: Number(fields.scopeScale.value), rateMode: fields.scopeRateMode.value };
        scopeMetadata = null; scopeOptions = selected.source === 'scope' ? { mode: settings.mode, destination: settings.destination, channels: [...selected.channels] } : null;
        startedAt = Date.now(); controls.startPreview(settings); await controller.start(settings); sync();
      } catch (error) { controls.clearPreview(); reportError(error); }
    },
    async stop() { try { await controller.stop(); } catch (error) { reportError(error); } },
    apply() { try {
      const history = scopeMetadata ? importedManifest.prepareScope(doc) : null, edit = controller.apply();
      if (scopeMetadata) { importedManifest.setScope(doc, { ...scopeMetadata, placement: scopeOptions.mode, startFrame: edit.startFrame, endFrame: edit.endFrame, channelMapping: scopeOptions.channels.map((_, source) => ({ source, destination: scopeOptions.destination + source })), ...history }); scopeMetadata = scopeOptions = null; }
      sync(); try { preview(); } catch (error) { throw new Error(`Recording applied, but preview could not be updated: ${error.message}`); }
    } catch (error) { reportError(error); } },
    async cancel() { try { await controller.cancel(); scopeMetadata = scopeOptions = null; controls.clearPreview(); sync(); } catch (error) { reportError(error); } },
    undo() { try { if (doc.undo()) preview(); sync(); } catch (error) { reportError(error); } },
    redo() { try { if (doc.redo()) preview(); sync(); } catch (error) { reportError(error); } },
    async import(event, fields) { try { const owner = doc, changed = await importReleasedWav({ event, fields, getDocument: () => doc, canImport, onCommitted: importedManifest.set }); if (changed && !disposed && doc === owner) { sync(); try { preview(); } catch (error) { throw new Error(`WAV imported, but preview could not be updated: ${error.message}`); } controls.setStatus(`Released WAV imported as an undoable edit.${changed.sourceManifest ? ' Export the destination manifest before further edits or closing.' : ''}`); } } catch (error) { reportError(error); } },
    async attachManifest(event) { try { if (await importedManifest.attach(event)) { sync(); controls.setStatus(`Matching ${importedManifest.kind(doc) === 'scope' ? 'scope' : 'imported'} acquisition manifest attached to this revision; its contents are not authenticated.`); } } catch (error) { reportError(error); } },
    async exportManifest(event) { try { if (await importedManifest.export(event)) controls.setStatus(`${importedManifest.kind(doc) === 'scope' ? 'Scope' : 'Imported'} acquisition manifest exported for this WAV.`); } catch (error) { reportError(error); } }
  };
  const controls = createWavRecordingControls(panel, recordButton, actions, recordingSelection); controls.setState('idle');
  const unsubscribeSelection = observeRecordingSource(recordingSelection, { controller: () => controller, cancel: actions.cancel, status: controls.setStatus, disposed: () => disposed });
  function onRecordingChange(update) {
    if (disposed) return;
    const now = Date.now();
    if (update.state !== 'recording' || now - lastStatus >= 100) {
      lastStatus = now; const rate = Number(controls.fields.rate.value) || 1, elapsed = startedAt ? `${((now - startedAt) / 1000).toFixed(2)} s elapsed` : '';
      controls.setStatus(update.state === 'recording' ? `Simulated acquisition: ${update.frames} samples per channel · ${(update.frames / rate).toFixed(2)} s of signal · ${elapsed}` : `${update.state}: ${update.reason || ''}${update.frames ? ` · ${update.frames} samples per channel · ${(update.frames / rate).toFixed(2)} s of signal · ${elapsed}` : ''}`);
    }
    controls.setState(update.state); sync();
  }
  async function reload() {
    if (disposed) return;
    if (dirty()) throw new Error('Apply or save the WAV changes before reloading');
    const current = ++loadId; recordButton.disabled = true;
    controller?.dispose(); controller = null; doc?.dispose(); doc = null; diskRevision = undefined;
    if (objectUrl) { if (audio.src === objectUrl) { audio.pause(); audio.removeAttribute('src'); audio.load(); } URL.revokeObjectURL(objectUrl); objectUrl = undefined; }
    sync();
    try {
      const response = await fetch(toNotebookAssetUrl(normalizeNotebookFilePath(filePath)), { cache: 'no-store' });
      if (!response.ok) throw new Error(`WAV document load failed (HTTP ${response.status})`);
      const bytes = await response.arrayBuffer(), revision = await documentRevision(bytes);
      if (disposed || current !== loadId) return;
      diskRevision = revision;
      const next = createWavRecordingDocument({ id: filePath, bytes, diskRevision: revision });
      controller?.dispose(); doc?.dispose(); doc = next;
      controller = createSimulatedRecordingController(doc, { onChange: onRecordingChange, onSamples: batch => controls.appendSamples(batch), onScopeMetadata: metadata => { scopeMetadata = metadata; } });
      controls.resetDefaults();
      hint.textContent = 'Simulated recording available. Import an explicitly exported PCM16 WAV segment; physical acquisition requires authorized protected deployment. If installed, open Nodevision Instrumentation (Simulation) from the application menu to use simulated instruments.';
      recordButton.disabled = false; preview(); sync();
    } catch (error) { if (!disposed && current === loadId) { hint.textContent = `Simulated recording unavailable: ${error.message}`; recordButton.disabled = true; } }
  }
  async function save(path = filePath) {
    if (!doc || !sameDocumentPath(path, filePath)) throw new Error('WAV recording can only save its owning document');
    if (replacementSaving) throw new Error('A WAV replacement save is already in progress');
    if (controller?.state !== 'idle') throw new Error('Apply or discard the simulated recording before saving');
    const saved = await doc.save(async ({ bytes, expected }) => {
      const [content, revision] = await Promise.all([toBase64FromBlob(new Blob([bytes], { type: 'audio/wav' })), documentRevision(bytes)]);
      const result = await saveDocumentRevision({ path: filePath, content, encoding: 'base64', mimeType: 'audio/wav' }, expected);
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
    replacementSaving = true; sync();
    try {
      const result = await saveDocumentRevision({ path: filePath, content: selected.base64, encoding: 'base64', mimeType: selected.mime }, diskRevision);
      if (result.savedCopy || result.reloaded || result.notSaved) throw new Error('Original WAV was not replaced; selection remains open');
    } finally { replacementSaving = false; if (!disposed) sync(); }
    if (!disposed) { replacement.clearIfCurrent(selected.revision); await reload(); status.textContent = 'WAV replacement saved.'; }
  }
  const blockPlayback = () => { if (controller?.state === 'recording') { audio.pause(); controls.setStatus('Playback is unavailable during simulated recording.'); } };
  audio.addEventListener('play', blockPlayback);
  const api = { filePath, isDirty: dirty, isSaving: () => Boolean(doc?.isSaving || replacementSaving), canSave: () => Boolean(doc), save, saveReplacement, reload,
    editorCell() { return panel.closest('.panel-cell'); },
    openToolbar() { if (disposed) return; controls.prepareOpen(); if (activeWavRecording() !== api || !document.querySelector('#sub-toolbar')) { controls.show(); return; } window.dispatchEvent(new CustomEvent('nv-show-subtoolbar', { detail: { heading: 'Record Signal', force: true, toggle: false } })); },
    mountToolbar(host) { return controls.mount(host); },
    activate() { if (!disposed) { activateSave(); sync(); } },
    deactivate() { audio.pause(); if (controller?.state === 'recording') controller.stop().catch(reportError); },
    dispose() { if (disposed) return; disposed = true; unsubscribeSelection(); unregister(); loadId++; controller?.dispose(); doc?.dispose(); audio.removeEventListener('play', blockPlayback); controls.dispose(); if (objectUrl) URL.revokeObjectURL(objectUrl); delete panel.__nvWavApi; } };
  const unregister = registerWavRecording(panel, filePath, api);
  panel.__nvWavApi = api; reload(); return api;
}
