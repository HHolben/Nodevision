// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavEditorRecording.mjs
// This module binds one simulated WAV recording controller and revision-aware document to the owning sound editor lifecycle.

import { createWavRecordingDocument } from '/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { createSimulatedRecordingController } from '/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.mjs';
import { documentRevision, sameDocumentPath, saveDocumentRevision } from '/utils/documentRevision.mjs';
import { normalizeNotebookFilePath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { toBase64FromBlob } from './SoundRecordingHelpers.mjs';
import { createWavRecordingControls } from './WavRecordingControls.mjs';

export function createWavEditorRecording({ filePath, panel, recordButton, hint, status, audio, updateWaveform, replacement, activateSave = () => {} }) {
  let doc, controller, disposed = false, loadId = 0, objectUrl, lastStatus = 0, diskRevision, replacementSaving = false;
  recordButton.disabled = true;
  panel.dataset.nvWavEditor = '';
  const dirty = () => Boolean(doc?.isDirty || replacementSaving || (controller && controller.state !== 'idle'));
  const sync = () => {
    replacement.input.disabled = replacement.clearButton.disabled = dirty();
    if ((!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel)) && (!window.activeCell || window.activeCell.contains?.(panel))) window.NodevisionState.fileIsDirty = dirty();
  };
  const reportError = error => { if (!disposed) { status.textContent = error?.message || String(error); controls.setStatus(status.textContent); sync(); } };
  const preview = () => {
    const previous = objectUrl; objectUrl = URL.createObjectURL(new Blob([doc.snapshot()], { type: 'audio/wav' }));
    audio.pause(); audio.src = objectUrl; updateWaveform(objectUrl); if (previous) URL.revokeObjectURL(previous);
  };
  const actions = {
    open(fields) { if (doc) { fields.rate.value = String(doc.format.sampleRate); fields.start.value = String(Math.min(audio.currentTime || 0, doc.format.frames / doc.format.sampleRate)); } },
    async start(fields) {
      try {
        if (!doc || replacement.hasSelection()) throw new Error('Save or clear the selected replacement before recording');
        audio.pause(); const f = doc.format;
        const settings = { sampleRate: Number(fields.rate.value), duration: Number(fields.duration.value), channels: Number(fields.channels.value),
          destination: Number(fields.destination.value) - 1, mode: fields.mode.value, startFrame: Math.round(Number(fields.start.value) * f.sampleRate),
          shape: fields.shape.value, frequency: Number(fields.frequency.value), amplitude: Number(fields.amplitude.value) };
        await controller.start(settings); sync();
      } catch (error) { reportError(error); }
    },
    async stop() { try { await controller.stop(); } catch (error) { reportError(error); } },
    apply() { try { controller.apply(); preview(); sync(); } catch (error) { reportError(error); } },
    async cancel() { try { await controller.cancel(); sync(); } catch (error) { reportError(error); } },
    undo() { try { if (doc.undo()) preview(); sync(); } catch (error) { reportError(error); } },
    redo() { try { if (doc.redo()) preview(); sync(); } catch (error) { reportError(error); } }
  };
  const controls = createWavRecordingControls(panel, recordButton, actions); controls.setState('idle');
  function onRecordingChange(update) {
    if (disposed) return;
    const now = Date.now();
    if (update.state !== 'recording' || now - lastStatus >= 100) {
      lastStatus = now; const rate = Number(controls.fields.rate.value) || 1;
      controls.setStatus(update.state === 'recording' ? `Simulated acquisition: ${(update.frames / rate).toFixed(2)} s acquired` : `${update.state}: ${update.reason || ''}`);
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
      controller = createSimulatedRecordingController(doc, { onChange: onRecordingChange });
      hint.textContent = 'Simulated recording available for supported PCM16 WAV. Physical acquisition requires authorized DMS integration.';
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
    activate() { if (!disposed) { activateSave(); sync(); } },
    deactivate() { audio.pause(); if (controller?.state === 'recording') controller.stop().catch(reportError); },
    dispose() { if (disposed) return; disposed = true; loadId++; controller?.dispose(); doc?.dispose(); audio.removeEventListener('play', blockPlayback); controls.dispose(); if (objectUrl) URL.revokeObjectURL(objectUrl); delete panel.__nvWavApi; } };
  panel.__nvWavApi = api; reload(); return api;
}
