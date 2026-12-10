// Nodevision/ApplicationSystem/Instrumentation/client/ScopeWavUi.mjs
// This module owns explicit scope conversion and separate revision-bound manifest export.
import { convertScopeForWav } from '../ScopeWavConversion.mjs';
import { priorScopeEdits } from './ScopeEditHistory.mjs';
import { validateManifestStructure } from '../../public/PanelInstances/Common/Waveform/Wav/ManifestStructure.mjs';

export function assertScopePlanCurrent(plan, wav, capture) {
  if (wav !== plan.wav || wav.revision !== plan.revision || capture !== plan.capture) throw Error('The scope capture or WAV changed; discard the staged recording.');
}

export function createScopeWavUi({ document, scopePanel, getWav, ready, clearPlayback, waveform, status, run }) {
  const el = id => document.getElementById(id);
  const manifests = new WeakMap(); let shownWav, shownRevision, attachmentSequence = 0;
  function showInfo(wav, revision, text) { shownWav = wav; shownRevision = revision; el('scope-wav-info').textContent = text; }
  function refresh() {
    const wav = getWav(), revision = wav.revision; if (shownWav === wav && shownRevision === revision) return;
    const matching = manifests.get(wav)?.has(revision);
    showInfo(wav, revision, matching ? 'A scope manifest is available for this WAV revision. Export it before closing; attached metadata is not authenticated.' : 'No scope manifest is associated with this WAV revision. Attach a matching exported manifest if available; its contents are not authenticated.');
  }
  function remember(wav, revision, metadata) {
    let revisions = manifests.get(wav); if (!revisions) { revisions = new Map(); manifests.set(wav, revisions); }
    revisions.delete(revision);
    revisions.set(revision, { document: wav, revision, metadata });
    while (revisions.size > 3) revisions.delete(revisions.keys().next().value);
  }
  function prepare() {
    if (!ready() || getWav().isSaving) throw Error('Finish the current recording or pending save first.');
    const wav = getWav(), capture = scopePanel.getCapture(), format = wav.format;
    const destination = Number(el('destination-channel').value) - 1;
    if (!Number.isSafeInteger(destination) || destination < 0 || destination + capture.waves.length > format.channels) throw Error('The selected WAV destination channels do not fit the scope capture.');
    const converted = convertScopeForWav(capture.waves, { unitsPerFullScale: Number(el('scope-wav-scale').value), destinationRate: format.sampleRate, rateMode: el('scope-wav-rate').value, synchronization: capture.synchronization });
    const mode = el('placement').value, startFrame = wav.caret, mapping = capture.waves.map((_, index) => ({ source: index, destination: destination + index }));
    const history = priorScopeEdits(manifests.get(wav)?.get(wav.revision)?.metadata);
    validateManifestStructure(history, { maxNodes: 19000 });
    return { wav, revision: wav.revision, capture, format, converted, mode, startFrame, destination, mapping, history };
  }
  function applied(plan, edit) {
    const { wav, capture, format, converted, mode, mapping } = plan;
    if (getWav() !== wav) throw Error('The WAV changed before scope metadata could be associated.');
    remember(wav, wav.revision, { ...converted.metadata, acquisitionId: capture.id, observedAt: capture.observedAt, sourceDevice: capture.source, instrumentCalibration: capture.calibration, placement: mode, startFrame: edit.startFrame, endFrame: edit.endFrame, channelMapping: mapping, ...plan.history });
    clearPlayback(); waveform();
    showInfo(wav, wav.revision, `Applied ${converted.metadata.destinationFrames} frames at ${format.sampleRate} Hz; scale ±${converted.metadata.unitsPerFullScale} V. Export the manifest with this exact WAV. Known earlier scope edits may have been overwritten; export acquisition records separately.`);
    status('Scope capture applied as one undoable WAV edit.');
  }
  el('scope-wav-apply').addEventListener('click', run(event => {
    if (!event.isTrusted) throw Error('Applying a scope capture requires a direct user action.');
    const plan = prepare(), edit = plan.wav.commit(plan.converted.recording, { mode: plan.mode, startFrame: plan.startFrame, mapping: plan.mapping });
    applied(plan, edit);
  }));
  el('scope-wav-attach').addEventListener('change', run(async event => {
    const input = event.currentTarget, file = input.files?.[0]; input.value = '';
    if (!event.isTrusted || !file) throw Error('Select a scope manifest directly.');
    const ticket = ++attachmentSequence;
    if (!ready() || getWav().isSaving) throw Error('Finish the current recording or pending save first.');
    if (file.size > 128 * 1024) throw Error('Scope manifest exceeds the size limit.');
    const wav = getWav(), revision = wav.revision; let parsed, text;
    try { text = await file.text(); } catch { if (ticket !== attachmentSequence) return; throw Error('Scope manifest could not be read.'); }
    if (ticket !== attachmentSequence) return;
    try { parsed = JSON.parse(text); } catch { throw Error('Scope manifest is not valid JSON.'); }
    validateManifestStructure(parsed);
    if (!parsed || Array.isArray(parsed) || parsed.version !== 1 || parsed.kind !== 'nodevision.scope-wav-conversion' || !/^[a-f0-9]{64}$/.test(parsed.wavSha256 || '')) throw Error('Unsupported scope conversion manifest.');
    try { priorScopeEdits(parsed); } catch { throw Error('Unsupported scope manifest history.'); }
    if (getWav() !== wav || wav.revision !== revision || !ready() || wav.isSaving) throw Error('The WAV changed while reading the manifest.');
    let digest; try { digest = await crypto.subtle.digest('SHA-256', wav.snapshot()); } catch (error) { if (ticket !== attachmentSequence) return; throw error; }
    if (ticket !== attachmentSequence) return;
    if (getWav() !== wav || wav.revision !== revision || !ready() || wav.isSaving) throw Error('The WAV changed while reading the manifest.');
    const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
    if (hash !== parsed.wavSha256) throw Error('Scope manifest does not match the current WAV.');
    const { wavSha256, ...metadata } = parsed; remember(wav, revision, metadata);
    showInfo(wav, revision, 'Matching manifest attached to this WAV revision. Its contents are not authenticated; export it again before closing or editing.');
    status('Matching scope manifest attached; contents are not authenticated.');
  }));
  el('scope-wav-manifest').addEventListener('click', run(async event => {
    if (!event.isTrusted) throw Error('Manifest export requires a direct user action.');
    const current = getWav(), item = manifests.get(current)?.get(current.revision);
    if (!item || item.document !== current || item.revision !== current.revision || current.isSaving) throw Error('No manifest matches the current WAV revision.');
    if (!window.confirm('Export the calibration manifest? Keep it with the exact matching WAV. A shared file can be read by other applications.')) return;
    const digest = await crypto.subtle.digest('SHA-256', current.snapshot());
    if (getWav() !== current || current.revision !== item.revision || current.isSaving) throw Error('The WAV changed while preparing the manifest.');
    const wavSha256 = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...item.metadata, wavSha256 }, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nodevision-scope-wav-manifest.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    status('Conversion manifest exported for the matching WAV SHA-256.');
  }));
  function assertCurrent(plan) {
    assertScopePlanCurrent(plan, getWav(), scopePanel.getCapture());
  }
  return Object.freeze({ prepare, applied, assertCurrent, refresh });
}
