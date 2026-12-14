// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavImportedManifest.mjs
// This module exports a selected source manifest bound to the exact edited destination WAV revision.
import { documentRevision } from '/utils/documentRevision.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { validateManifestStructure } from '/PanelInstances/Common/Waveform/Wav/ManifestStructure.mjs';
import { priorScopeEdits } from '/PanelInstances/Common/Waveform/Wav/ScopeEditHistory.mjs';

export function createWavImportedManifest({ getDocument, canExport }) {
  const documents = new WeakMap(); let attachmentSequence = 0;
  function remember(document, metadata, scope = false, acquisition = false) {
    if (!scope && !acquisition && !metadata?.sourceManifest) return;
    let revisions = documents.get(document); if (!revisions) { revisions = new Map(); documents.set(document, revisions); }
    revisions.delete(document.revision);
    revisions.set(document.revision, { document, revision: document.revision, metadata, scope, acquisition });
    while (revisions.size > 3) revisions.delete(revisions.keys().next().value);
  }
  return Object.freeze({
    set: remember,
    prepareScope(document) {
      const selected = documents.get(document)?.get(document.revision);
      const history = priorScopeEdits(selected?.scope ? selected.metadata : null);
      validateManifestStructure(history, { maxNodes: 19000 }); return history;
    },
    setScope(document, metadata) { remember(document, metadata, true); },
    setAcquisition(document, metadata) { remember(document, metadata, false, true); },
    has(document) { return Boolean(document && documents.get(document)?.has(document.revision)); },
    kind(document) { const selected = document && documents.get(document)?.get(document.revision); return selected ? (selected.scope ? 'scope' : selected.acquisition ? 'acquisition' : 'import') : null; },
    async attach(event) {
      const input = event.target, file = input.files?.[0]; input.value = '';
      if (!event.isTrusted || !file) throw Error('Select an imported acquisition manifest directly.');
      const ticket = ++attachmentSequence;
      if (!canExport()) throw Error('Finish the current recording or pending save first.');
      if (file.size > 256 * 1024) throw Error('Imported acquisition manifest exceeds the size limit.');
      const current = getDocument(), revision = current.revision; let parsed, text;
      try { text = await file.text(); } catch { if (ticket !== attachmentSequence) return false; throw Error('Imported acquisition manifest could not be read.'); }
      if (ticket !== attachmentSequence) return false;
      try { parsed = JSON.parse(text); } catch { throw Error('Imported acquisition manifest is not valid JSON.'); }
      validateManifestStructure(parsed);
      const scope = parsed?.kind === 'nodevision.scope-wav-conversion', acquisition = parsed?.kind === 'nodevision.microphone-wav-acquisition';
      if (!parsed || Array.isArray(parsed) || parsed.version !== 1 || !/^[a-f0-9]{64}$/.test(parsed.wavSha256 || '') || (!scope && !acquisition && (parsed.kind !== 'nodevision.wav-import' || !/^[a-f0-9]{64}$/.test(parsed.sourceSha256 || '') || parsed.sourceManifest?.version !== 1 || !['nodevision.scope-wav-conversion', 'nodevision.microphone-wav-acquisition'].includes(parsed.sourceManifest?.kind) || parsed.sourceManifest?.wavSha256 !== parsed.sourceSha256))) throw Error('Unsupported imported acquisition manifest.');
      if (scope) { try { priorScopeEdits(parsed); } catch { throw Error('Unsupported scope manifest history.'); } }
      if (getDocument() !== current || current.revision !== revision || !canExport()) throw Error('The WAV editor changed while reading the manifest.');
      let hash; try { hash = await documentRevision(current.snapshot()); } catch (error) { if (ticket !== attachmentSequence) return false; throw error; }
      if (ticket !== attachmentSequence) return false;
      if (getDocument() !== current || current.revision !== revision || !canExport()) throw Error('The WAV editor changed while reading the manifest.');
      if (hash !== parsed.wavSha256) throw Error('Imported acquisition manifest does not match the current WAV.');
      const { wavSha256, ...rest } = parsed, { version, kind, ...importMetadata } = rest;
      remember(current, scope || acquisition ? rest : importMetadata, scope, acquisition); return true;
    },
    async export(event) {
      if (!event.isTrusted) throw Error('Manifest export requires a direct user action.');
      const current = getDocument(), selected = current && documents.get(current)?.get(current.revision);
      if (!selected || selected.document !== current || selected.revision !== current.revision || !canExport()) throw Error('No imported acquisition manifest matches the current WAV revision.');
      if (!await confirmWorkspace('Export the imported acquisition manifest? Keep it with the exact destination WAV and its original source records.', { title: 'Export acquisition manifest', confirmText: 'Export' })) return false;
      if (getDocument() !== current || selected.revision !== current.revision || !canExport()) throw Error('The WAV changed while preparing the manifest.');
      const wavSha256 = await documentRevision(current.snapshot());
      if (getDocument() !== current || selected.revision !== current.revision || !canExport()) throw Error('The WAV changed while preparing the manifest.');
      const output = selected.scope || selected.acquisition ? { ...selected.metadata, wavSha256 } : { version: 1, kind: 'nodevision.wav-import', ...selected.metadata, wavSha256 };
      const url = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2) + '\n'], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'nodevision-wav-import-manifest.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      return true;
    }
  });
}
