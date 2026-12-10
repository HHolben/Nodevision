// Nodevision/ApplicationSystem/Instrumentation/client/MicrophoneManifestUi.mjs
// Associate reviewed microphone conversion details with recent WAV revisions and explicitly release a hash-bound record.
import { validateManifestStructure } from '../../public/PanelInstances/Common/Waveform/Wav/ManifestStructure.mjs';

export function createMicrophoneManifestUi({ document, getWav, ready, status, run }) {
  const revisions = new WeakMap(), info = document.getElementById('mic-manifest-info'); let attachmentSequence = 0;
  const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');
  function remember(wav, metadata) {
    let map = revisions.get(wav); if (!map) { map = new Map(); revisions.set(wav, map); }
    map.delete(wav.revision); map.set(wav.revision, metadata); while (map.size > 3) map.delete(map.keys().next().value);
  }
  function refresh() {
    const wav = getWav(), matching = revisions.get(wav)?.has(wav.revision);
    info.textContent = matching ? 'Microphone metadata is available for this WAV revision. Export it with the exact WAV before closing; attached contents are not authenticated.' : 'No microphone metadata is associated with this WAV revision.';
  }
  function record(wav, settings, adapter, binding, edit, frames) {
    const actual = adapter?.status || {}, track = actual.mediaSettings || {}, format = wav.format;
    const metadata = { version: 1, kind: 'nodevision.microphone-wav-acquisition', source: settings.source,
      inputChannels: [...binding.selection.channelIds], requestedSampleRate: settings.sampleRate, requestedDuration: settings.duration,
      inputFrames: frames, requestedProcessing: { ...settings.processing }, graphMode: settings.graphMode, actualTrack: { channelCount: track.channelCount ?? null, sampleRate: track.sampleRate ?? null,
        echoCancellation: track.echoCancellation ?? null, noiseSuppression: track.noiseSuppression ?? null, autoGainControl: track.autoGainControl ?? null },
      contextSampleRate: actual.contextSampleRate ?? null, workletChannels: actual.workletChannels ?? null,
      trackToContextRate: !track.sampleRate || !actual.contextSampleRate ? 'unknown' : track.sampleRate === actual.contextSampleRate ? 'reported rates match' : 'reported rates differ; browser graph manages adaptation',
      channelConversion: settings.channelMix,
      destinationSampleRate: format.sampleRate, destinationChannels: format.channels, placement: settings.mode,
      destinationFirstChannel: settings.destination + 1, startFrame: edit.startFrame, endFrame: edit.endFrame,
      sampleRateConversion: settings.sampleRate === format.sampleRate ? 'none' : 'windowed-sinc low-pass, radius 16/cutoff, edge extension' };
    remember(wav, metadata);
  }
  document.getElementById('mic-manifest-attach').addEventListener('change', run(async event => {
    const input = event.currentTarget, file = input.files?.[0]; input.value = '';
    if (!event.isTrusted || !file) throw Error('Select microphone metadata directly.');
    const ticket = ++attachmentSequence;
    if (!ready() || getWav().isSaving) throw Error('Finish the current recording or pending save first.');
    if (file.size > 128 * 1024) throw Error('Microphone metadata exceeds the size limit.');
    const wav = getWav(), revision = wav.revision; let parsed, text;
    try { text = await file.text(); } catch { if (ticket !== attachmentSequence) return; throw Error('Microphone metadata could not be read.'); }
    if (ticket !== attachmentSequence) return;
    try { parsed = JSON.parse(text); } catch { throw Error('Microphone metadata is not valid JSON.'); }
    validateManifestStructure(parsed);
    if (!parsed || Array.isArray(parsed) || parsed.version !== 1 || parsed.kind !== 'nodevision.microphone-wav-acquisition' || !/^[a-f0-9]{64}$/.test(parsed.wavSha256 || '')) throw Error('Unsupported microphone metadata.');
    if (getWav() !== wav || wav.revision !== revision || !ready() || wav.isSaving) throw Error('The WAV changed while reading microphone metadata.');
    let digest; try { digest = await hash(wav.snapshot()); } catch (error) { if (ticket !== attachmentSequence) return; throw error; }
    if (ticket !== attachmentSequence) return;
    if (getWav() !== wav || wav.revision !== revision || !ready() || wav.isSaving) throw Error('The WAV changed while reading microphone metadata.');
    if (digest !== parsed.wavSha256) throw Error('Microphone metadata does not match the current WAV.');
    const { wavSha256, ...metadata } = parsed; remember(wav, metadata); refresh();
    status('Matching microphone metadata attached; contents are not authenticated.');
  }));
  document.getElementById('mic-manifest-export').addEventListener('click', run(async event => {
    if (!event.isTrusted) throw Error('Microphone metadata export requires a direct user action.');
    const wav = getWav(), revision = wav.revision, metadata = revisions.get(wav)?.get(revision);
    if (!metadata || !ready() || wav.isSaving) throw Error('No microphone metadata matches the current WAV revision.');
    if (!window.confirm('Export microphone metadata, including the input label? Keep it with the exact matching WAV.')) return;
    const wavSha256 = await hash(wav.snapshot());
    if (getWav() !== wav || wav.revision !== revision || !ready() || wav.isSaving) throw Error('The WAV changed while preparing the microphone metadata.');
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...metadata, wavSha256 }, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nodevision-microphone-wav-manifest.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    status('Microphone metadata exported for the matching WAV SHA-256.');
  }));
  return Object.freeze({ record, refresh });
}
