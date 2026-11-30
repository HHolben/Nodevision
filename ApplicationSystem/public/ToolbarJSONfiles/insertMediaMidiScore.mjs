// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/insertMediaMidiScore.mjs
// This file inserts a Notebook-relative MIDI score reference through the existing media panel and Notebook picker.
import { openNodevisionOverlayPanel } from '/TemplateSystem/NodevisionOverlayPanel.mjs';
import { getRelativeNotebookReference, normalizeNotebookFilePath } from '/utils/notebookPath.mjs';
import { captureInsertMediaOriginContext, openInsertMediaPanel } from './insertMediaPanel.mjs';
import { createMediaBatch } from './insertMediaBatch.mjs';
import { escapeHtml } from './insertMediaCommon.mjs';
import { installPublishedMidi } from './installPublishedMidi.mjs';

export async function openMidiScoreInsertion() {
  const originContext = captureInsertMediaOriginContext({ familyKey: 'MIDI Score' });
  const panel = await openInsertMediaPanel('Insert MIDI Score', 'MIDI Score', { originContext });
  const form = document.createElement('form');
  form.innerHTML = '<label>Notebook MIDI file <input data-source type="text" placeholder="Music/Carol.mid" required></label> <button type="button" data-browse>Browse Notebook…</button> <button type="submit">Insert score</button><div data-field="status" role="status"></div>';
  panel.mount.append(form); const batch = createMediaBatch(form), input = form.querySelector('[data-source]'), status = form.querySelector('[data-field="status"]');
  form.querySelector('[data-browse]').onclick = async () => {
    const picked = await openNodevisionOverlayPanel('ImageMapNotebookPicker', { displayName: 'Select MIDI score' }, { panelClass: 'InfoPanel' });
    if (picked?.path && !picked.isDirectory) input.value = picked.path;
  };
  batch.onSubmit(async () => {
    const path = normalizeNotebookFilePath(input.value);
    if (!path || /^(?:\/|[a-z][a-z0-9+.-]*:)/i.test(input.value) || !/\.midi?$/i.test(path)) { status.textContent = 'Choose a .mid or .midi file in the Notebook.'; return false; }
    const ref = getRelativeNotebookReference({ sourcePath: originContext.originEditorPath, targetPath: path });
    if (!window.HTMLWysiwygTools?.hasPublishedMidiRuntime?.()) {
      const runtime = await installPublishedMidi(originContext.originEditorPath);
      if (!window.HTMLWysiwygTools?.appendScriptForSave?.(`/* nodevision-published-midi */ import(${JSON.stringify('./' + runtime)});`, 'nodevision-published-midi')) throw Error('Could not add the score runtime to this document.');
    }
    batch.insertHtml(`<div data-nv-midi-score="${escapeHtml(ref)}" contenteditable="false" style="width:100%;max-width:800px"></div>`);
    panel.closeBtn.click(); return true;
  });
}
