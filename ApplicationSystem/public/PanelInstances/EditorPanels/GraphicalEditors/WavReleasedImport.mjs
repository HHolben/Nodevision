// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavReleasedImport.mjs
// This module imports an explicitly selected PCM16 WAV as an undoable recording edit.
import { inspectPcm16RecordingFile } from '/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';
import { documentRevision } from '/utils/documentRevision.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { validateManifestStructure } from '/PanelInstances/Common/Waveform/Wav/ManifestStructure.mjs';

export async function importReleasedWav({ event, fields, getDocument, canImport, onCommitted }) {
  const input = event.target, file = input.files?.[0], manifestFile = fields.manifest.files?.[0]; input.value = ''; fields.manifest.value = '';
  if (!event.isTrusted || !file) throw Error('Select an exported WAV directly to import it.');
  if (!canImport()) throw Error('Finish the current recording or save before importing.');
  if (file.size > 64 * 1024 * 1024) throw Error('The selected WAV exceeds the file size limit.');
  const doc = getDocument(), revision = doc.revision, bytes = await file.arrayBuffer();
  let sourceManifest, sourceSha256;
  if (manifestFile) {
    if (manifestFile.size > 128 * 1024) throw Error('Acquisition manifest exceeds the size limit.');
    try { sourceManifest = JSON.parse(await manifestFile.text()); } catch { throw Error('Acquisition manifest is not valid JSON.'); }
    validateManifestStructure(sourceManifest, { maxDepth: 31, maxNodes: 19000 });
    if (!sourceManifest || Array.isArray(sourceManifest) || !['nodevision.scope-wav-conversion', 'nodevision.microphone-wav-acquisition'].includes(sourceManifest.kind) || sourceManifest.version !== 1 || !/^[a-f0-9]{64}$/.test(sourceManifest.wavSha256 || '')) throw Error('Unsupported acquisition manifest.');
    sourceSha256 = await documentRevision(bytes);
    if (sourceSha256 !== sourceManifest.wavSha256) throw Error(`${sourceManifest.kind === 'nodevision.scope-wav-conversion' ? 'Scope' : 'Microphone'} manifest does not match the selected WAV.`);
  }
  if (getDocument() !== doc || doc.revision !== revision || !canImport()) throw Error('The WAV editor changed while the import was being read.');
  const source = inspectPcm16RecordingFile(bytes), target = doc.format;
  const mode = fields.mode.value, startFrame = mode === 'append' ? target.frames : Math.round(Number(fields.start.value) * target.sampleRate), destination = Number(fields.destination.value) - 1;
  if (!['append', 'overwrite'].includes(mode) || !Number.isSafeInteger(startFrame) || startFrame < 0 || startFrame > target.frames || !Number.isSafeInteger(destination) || destination < 0 || destination + source.channels > target.channels || !source.frames || source.frames * source.channels > 4_000_000) throw Error('Choose a valid placement and enough destination channels for this WAV.');
  const change = source.rate === target.sampleRate ? 'The sample rate is preserved.' : `The signal will be resampled to ${target.sampleRate} Hz.`;
  if (!await confirmWorkspace(`Import the explicitly selected WAV (${source.channels} channel(s), ${source.rate} Hz, ${source.frames} frames)? ${change} Placement: ${mode} at destination frame ${startFrame}, starting at channel ${destination + 1}. ${sourceManifest ? 'The source hash matches the selected manifest; its contents are not authenticated. You can export it with the resulting destination WAV.' : 'An acquisition manifest describes the exported source WAV, not this edited destination; retain it and record the destination placement separately.'} This adds one undoable edit.`, { title: 'Import WAV', confirmText: 'Import' })) return false;
  if (getDocument() !== doc || doc.revision !== revision || !canImport()) throw Error('The WAV editor changed during import review.');
  const channels = Array.from({ length: source.channels }, (_, c) => Float64Array.from({ length: source.frames }, (_, i) => source.view.getInt16(source.data.start + i * source.align + c * 2, true) / 32768));
  const mapping = channels.map((_, source) => ({ source, destination: destination + source }));
  const edit = doc.commit({ channels, sampleRate: source.rate, unit: 'normalized' }, { mode, startFrame, mapping });
  const result = { sourceManifest, sourceSha256, sourceSampleRate: source.rate, destinationSampleRate: target.sampleRate, sourceFrames: source.frames, destinationFrames: edit.endFrame - edit.startFrame, resampling: source.rate === target.sampleRate ? 'none' : 'windowed-sinc low-pass, radius 16/cutoff, edge extension', mode, mapping, ...edit };
  onCommitted(doc, result); return result;
}
