// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAcquisitionUi.mjs
// This module stages reviewed browser microphone samples inside the isolated origin.
import { createReviewedRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../../public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';
import { microphoneChannelMode } from './MicrophoneChannelMode.mjs';

export function microphoneCaptureStatus(message, { embedded, channelMode, authorizedChannels } = {}) {
  const text = String(message || '');
  if (!['1', 'mono'].includes(channelMode) || authorizedChannels !== 1 || !text.includes('Requested 1 microphone channel(s); browser reported 2.')) return text;
  const close = embedded ? 'Close the microphone panel' : 'Close the microphone window';
  return `${text} ${close}, then click Authorize Microphone in the WAV editor. In the microphone selection, choose “Stereo input, average to mono” and authorize it; then try Record again.`;
}

export function createMicrophoneAcquisitionUi({ document, authorization, remote, requestProposal }) {
  const el = id => document.getElementById(id); let controller, wav, preparing = false, cancelling = false, cancelPending, disposed = false, intentGeneration = 0;
  const focused = () => document.visibilityState !== 'hidden' && (typeof document.hasFocus !== 'function' || document.hasFocus());
  const captureStatus = message => microphoneCaptureStatus(message, { embedded: Boolean(requestProposal), channelMode: el('channels').value, authorizedChannels: authorization.selected?.channels });
  function refresh() {
    const state = controller?.state || 'idle', busy = preparing || cancelling || !['idle', 'review'].includes(state), disconnected = remote?.connected === false;
    el('record').disabled = disposed || disconnected || state !== 'idle' || preparing || cancelling || authorization.state !== 'authorized' || Boolean(remote && !(requestProposal ? remote.draftReady : remote.proposal));
    el('stop').disabled = disposed || state !== 'recording';
    el('cancel').disabled = disposed || cancelling || (!controller || state === 'idle') && !preparing;
    const locked = busy || state === 'review', auth = authorization.state;
    el('discover').disabled = disconnected || locked || ['waiting-permission', 'selecting'].includes(auth);
    el('microphone').disabled = disconnected || locked || !['selection-required', 'authorized'].includes(auth);
    el('authorize').disabled = disconnected || locked || !['selection-required', 'authorized'].includes(auth) || !el('microphone').value;
    for (const id of ['channels', 'rate', 'duration']) el(id).disabled = locked;
  }
  function preview() {
    const parsed = parseWavFormat(controller.preview()), canvas = el('preview'), context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height); context.beginPath();
    for (let x = 0; x < canvas.width; x++) {
      const frame = Math.min(parsed.frames - 1, Math.floor(x * parsed.frames / canvas.width));
      const sample = parsed.view.getInt16(parsed.data.start + frame * parsed.align, true) / 32768;
      const y = canvas.height / 2 - sample * canvas.height / 2; if (!x) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.stroke(); canvas.dataset.frames = String(parsed.frames); canvas.dataset.channels = String(parsed.channels);
  }
  async function record(event) {
    if (!event.isTrusted || !focused() || disposed || preparing || cancelling || controller && controller.state !== 'idle' || authorization.state !== 'authorized') throw Error('An authorized microphone and direct, focused user action are required.');
    const selection = authorization.selected, source = authorization.provider, expected = requestProposal ? remote?.draft : null, token = ++intentGeneration;
    if (requestProposal && (!remote?.draftReady || !expected)) throw Error('Review the current WAV recording settings before recording.');
    const channelMode = microphoneChannelMode(el('channels').value, selection);
    if (!channelMode || expected && expected.channels !== channelMode.outputChannels) throw Error('The requested channels differ from the authorized microphone channels. Authorize the matching channels.');
    preparing = true; refresh();
    try {
      if (requestProposal) {
        requestProposal();
        for (let i = 0; i < 100 && !remote.proposal; i++) { if (disposed || token !== intentGeneration) throw Error('Recording request cancelled.'); await new Promise(resolve => setTimeout(resolve, 100)); }
      }
      const proposal = remote?.proposal, sampleRate = proposal?.sampleRate ?? Number(el('rate').value), duration = proposal?.duration ?? Number(el('duration').value);
      if (remote && !proposal) throw Error('No workspace recording request is awaiting review.');
      if (expected && Object.keys(expected).some(key => expected[key] !== proposal[key])) throw Error('The WAV recording settings changed. Review them before recording.');
      if (!focused() || disposed || token !== intentGeneration || authorization.state !== 'authorized' || authorization.selected !== selection || authorization.provider !== source) throw Error('Microphone authorization or focus changed before recording.');
      if (proposal && proposal.channels !== channelMode.outputChannels) throw Error('Choose and authorize microphone channels matching the workspace request.');
      if (!Number.isSafeInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000 || !Number.isFinite(duration) || duration <= 0 || duration > 30 || Math.round(sampleRate * duration) * selection.channels > 4000000) throw Error('Choose a supported sample rate and bounded duration.');
      controller?.dispose(); wav?.dispose();
      const mix = channelMode.mix;
      wav = createWavRecordingDocument({ id: 'isolated-staging.wav', diskRevision: 'new', bytes: encodeWav({ sampleRate, channels: Array.from({ length: mix ? 1 : selection.channels }, () => new Float32Array()) }) });
      controller = createReviewedRecordingController(wav, { provider: source.createProvider(), onChange(update) {
        if (disposed) return;
        el('capture-status').textContent = update.state === 'review'
          ? `Recording finished: ${update.frames || 0} frames. Preparing waveform preview and release…`
          : captureStatus(`${update.state}: ${update.frames || 0} frames${update.reason ? ` · ${update.reason}` : ''}`);
        if (update.state === 'review') { try { preview(); } catch (error) { el('capture-status').textContent = String(error?.message || error); } }
        remote?.onCaptureChange(update);
        refresh();
      } });
      delete el('preview').dataset.frames; delete el('preview').dataset.channels;
      const settings = source.configure({ sampleRate, duration, destination: 0, mode: 'append', startFrame: 0, ...(mix ? { channelMix: 'stereo-average' } : {}) }, { source: selection.runtimeId, channels: Array.from({ length: selection.channels }, (_, index) => index) });
      await controller.prepare(settings); await remote?.started(); await controller.approve();
    } catch (error) { await remote?.failed('acquisition'); throw error; }
    finally { preparing = false; refresh(); }
  }
  const run = action => async event => { try { await action(event); } catch (error) { if (!disposed) el('capture-status').textContent = captureStatus(error?.message || error); } finally { refresh(); } };
  el('record').addEventListener('click', run(record));
  el('stop').addEventListener('click', run(async event => { if (!event.isTrusted) throw Error('Stopping requires a direct user action.'); await controller.stop(); }));
  function cancel() {
    if (cancelPending) return cancelPending;
    intentGeneration++; const active = controller?.state !== 'review'; cancelling = true; refresh();
    cancelPending = (async () => {
      await controller?.cancel();
      if (active && authorization.state === 'authorized') authorization.invalidate();
      delete el('preview').dataset.frames; delete el('preview').dataset.channels;
      el('preview').getContext('2d').clearRect(0, 0, el('preview').width, el('preview').height);
    })().finally(() => { cancelling = false; cancelPending = undefined; refresh(); });
    return cancelPending;
  }
  el('cancel').addEventListener('click', run(async event => { if (!event.isTrusted) throw Error('Cancellation requires a direct user action.'); await cancel(); await remote?.failed('acquisition'); }));
  async function interrupt() {
    if (disposed || (!preparing && (!controller || controller.state === 'idle'))) return false;
    await cancel(); await remote?.failed('acquisition');
    if (!disposed) el('capture-status').textContent = 'Recording interrupted when the recording panel lost focus. Pending samples were discarded.';
    return true;
  }
  return Object.freeze({ refresh, preview: () => controller?.preview(), stop: () => controller?.stop(), cancel, interrupt, dispose() { disposed = true; intentGeneration++; controller?.dispose(); wav?.dispose(); } });
}
