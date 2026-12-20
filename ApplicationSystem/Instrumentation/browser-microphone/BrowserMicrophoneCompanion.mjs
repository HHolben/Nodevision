// Nodevision/ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneCompanion.mjs
// This module reviews workspace proposals and explicitly releases bounded recordings from the isolated origin.
import { parseWavFormat } from '../../public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';
import { validateHandoffProposal } from '../handoff/HandoffProposal.mjs';
import { microphoneChannelMode } from './MicrophoneChannelMode.mjs';

export function createBrowserMicrophoneCompanion({ document, authorization, acquisition, authorizationStatus = () => authorization.state, onReleased = () => {}, onDisconnected = () => {}, embedded = false }) {
  const el = id => document.getElementById(id); let job, disposed = false, polling = false, releasing = false, releaseReady = false, started = false, failureSince = null, connected = true, draft, draftKey = '', draftSince = 0, draftTimer, waitingSince;
  const draftReasons = new Set(['Open the WAV editor and its Record Signal controls.', 'Select and authorize a microphone in the WAV editor.', 'Wait for the WAV document to finish loading or saving.', 'The WAV document is unavailable for recording. Check the WAV editor status.', 'Apply or discard the current recording and clear any selected replacement.', 'Return to the intended WAV editor and open Record Signal.', 'Check the recording settings: choose 1 or 2 channels, 8000–192000 Hz, a duration up to 30 seconds, and valid destination and caret values.']);
  const connectionHelp = embedded ? 'Microphone connection failed. Return to the WAV editor and click Authorize Microphone to start a new session.' : 'The isolated microphone connection is unavailable. Return to the WAV editor and click Authorize Microphone to open a new window.';
  const retryHelp = 'The microphone connection was interrupted; retrying. If it does not recover, return to the WAV editor and click Authorize Microphone.';
  const waitingHelp = 'Waiting for a recording request. In the WAV editor, click Record and confirm the review, then return here.';
  const delayedHelp = 'Still waiting for a recording request. If you already clicked Record, check the WAV editor status and confirm its review. If the request failed, correct the reported problem and try again.';
  async function api(body, keepalive = false) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 2000);
    try { let response;
      if (!connected) throw Error(connectionHelp);
      try { response = await fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', keepalive, signal: abort.signal }); }
      catch { const error = Error(connectionHelp); error.connectionLost = true; throw error; }
      if (!response.ok) throw Error(connectionHelp);
      try { return await response.json(); } catch { throw Error(connectionHelp); } }
    finally { clearTimeout(timer); }
  }
  function refresh() { el('release').disabled = !job || !releaseReady || releasing; el('deny-release').disabled = !job || !releaseReady || releasing; acquisition()?.refresh(); }
  function draftStatus(next, explanation) {
    if (job || !embedded || !connected || authorization.state !== 'authorized') return;
    el('capture-status').textContent = !next ? `Record is unavailable. ${explanation} Use Edit recording settings above to return.`
      : Date.now() - draftSince >= 750 && el('record')?.disabled === false ? 'Ready to record. Check the settings above, then click Record.' : 'Preparing recording settings…';
  }
  async function discard(reason) { job = undefined; releaseReady = false; started = false; releasing = false; await acquisition()?.cancel(); el('proposal').textContent = reason; refresh(); }
  async function poll() {
    if (disposed || polling || !connected) return; polling = true;
    try {
      const selected = authorization.selected, channelMode = el('channels').value;
      const outputChannels = microphoneChannelMode(channelMode, selected)?.outputChannels ?? null;
      const response = await api({ action: 'poll', ready: authorization.state === 'authorized' && authorization.provider?.valid === true && outputChannels !== null, outputChannels, state: authorizationStatus(), label: el('microphone').selectedOptions[0]?.textContent || '' });
      el('requested-microphone').textContent = `Workspace-reported input: ${response.requestedLabel}. This name is not verified across origins; select the actual microphone below.`;
      let receivedProposal;
      if (response.proposal) {
        if (job) throw Error('A second proposal arrived during recording.');
        waitingSince = undefined; job = response.proposal; receivedProposal = job; const p = job.proposal;
        el('proposal').textContent = `Workspace-reported destination: ${p.documentId}, revision ${p.revision} (not independently verified). Requested ${p.channels} channel(s), ${p.sampleRate} Hz, up to ${p.duration} seconds. Confirm the input and press Record to approve acquisition.`;
        el('rate').value = String(p.sampleRate); el('duration').value = String(p.duration); refresh();
      }
      if (job) {
        const state = await api({ action: 'check', id: job.id });
        if (state.cancelled) { const id = job.id; await discard(`Workspace recording request ${state.state === 'expired' ? 'expired' : 'was cancelled'}; pending samples discarded. Return to the WAV editor to request a new recording.`); await api({ action: 'cancelled', id }).catch(() => {}); }
        else {
          if (!embedded && job === receivedProposal) el('capture-status').textContent = 'New recording request received. Check the microphone and channel selection.';
          if (state.stop && started && !releaseReady) await acquisition()?.stop();
        }
      }
      // A failed workspace submission cannot be observed by this origin.
      // Suggest where to check without implying that a request was received.
      // Preserve terminal and release messages until a new proposal arrives.
      if (!embedded && !job && authorization.state === 'authorized' && authorization.provider?.valid === true && outputChannels !== null) {
        const current = el('proposal').textContent;
        if (!current || current === waitingHelp || current === delayedHelp) {
          waitingSince ??= Date.now();
          el('proposal').textContent = Date.now() - waitingSince >= 15000 ? delayedHelp : waitingHelp;
        }
      } else if (!job) {
        waitingSince = undefined;
        if ([waitingHelp, delayedHelp].includes(el('proposal').textContent)) el('proposal').textContent = '';
      }
      failureSince = null;
      if (!connected || el('capture-status').textContent === retryHelp) { connected = true; if ([connectionHelp, retryHelp].includes(el('capture-status').textContent)) el('capture-status').textContent = 'Connection restored. Review the microphone selection.'; refresh(); }
    } catch (error) {
      failureSince ??= Date.now();
      if ((error.connectionLost || Date.now() - failureSince > 5000) && connected) {
        connected = false;
        clearInterval(timer);
        if (job) await discard('Workspace connection lost; pending samples discarded.').catch(() => {});
        authorization.invalidate(); try { onDisconnected(); } catch { /* Disconnection remains terminal. */ } refresh();
      }
      if (!disposed) el('capture-status').textContent = connected ? retryHelp : connectionHelp;
    } finally { polling = false; }
  }
  async function failed(stage) { if (!job) return; const id = job.id; job = undefined; releaseReady = false; started = false; el('proposal').textContent = stage === 'release' ? 'Recording release failed or was declined. Return to the WAV editor and start a new recording.' : 'Recording request failed or was cancelled. Check the recording status, then return to the WAV editor to try again.'; try { await api({ action: 'fail', id, stage }); } catch {} refresh(); }
  async function release(event) {
    const focused = () => document.visibilityState !== 'hidden' && (typeof document.hasFocus !== 'function' || document.hasFocus());
    if (!event.isTrusted || !focused() || !job || !releaseReady || releasing) throw Error('A direct, focused user action is required to release this recording.');
    const current = job, target = current.proposal; releasing = true; refresh();
    try {
      const wav = parseWavFormat(acquisition().preview());
      if (wav.encoding !== 1 || wav.bits !== 16 || wav.rate !== target.sampleRate || wav.channels !== target.channels || wav.frames < 1 || wav.frames > Math.round(target.sampleRate * target.duration) || wav.frames * wav.channels > 4000000) throw Error('Recording does not match the reviewed request.');
      await api({ action: 'begin', id: current.id, header: { documentId: target.documentId, revision: target.revision, frames: wav.frames, sampleRate: wav.rate, channels: wav.channels } });
      const digestBytes = new Uint8Array(wav.frames * wav.channels * 4); let digestOffset = 0;
      for (let offset = 0; offset < wav.frames; offset += 8192) {
        if (!focused() || disposed || job !== current) throw Error('Recording release was cancelled.');
        const count = Math.min(8192, wav.frames - offset), channels = Array.from({ length: wav.channels }, (_, channel) => Array.from({ length: count }, (_, frame) => wav.view.getInt16(wav.data.start + (offset + frame) * wav.align + channel * 2, true) / 32768));
        for (const channel of channels) { const bytes = new DataView(digestBytes.buffer, digestOffset, channel.length * 4); channel.forEach((value, index) => bytes.setFloat32(index * 4, value, true)); digestOffset += channel.length * 4; }
        await api({ action: 'chunk', id: current.id, offset, channels });
      }
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', digestBytes))].map(value => value.toString(16).padStart(2, '0')).join('');
      if (!focused() || disposed || job !== current) throw Error('Recording release was cancelled.');
      await api({ action: 'finish', id: current.id, sha256: hash });
      job = undefined; releaseReady = false; started = false; draft = undefined; draftKey = ''; await acquisition().cancel(); el('proposal').textContent = 'Recording released to the requesting workspace. Review it in the WAV editor.'; try { onReleased(); } catch { /* The released result is already committed. */ }
    } catch (error) { await failed('release'); await acquisition()?.cancel().catch(() => {}); throw error; }
    finally { releasing = false; refresh(); }
  }
  el('release').addEventListener('click', async event => { try { await release(event); } catch (error) { el('capture-status').textContent = String(error?.message || error); } });
  el('deny-release').addEventListener('click', async event => { if (!event.isTrusted || !job) return; await failed('release'); await acquisition().cancel(); el('proposal').textContent = 'Recording release denied.'; });
  const timer = setInterval(() => { void poll(); }, 250); void poll();
  return Object.freeze({
    get connected() { return connected; },
    get proposal() { return job?.proposal; },
    get draft() { return draft; },
    get draftReady() { return Boolean(draft && Date.now() - draftSince >= 750); },
    updateDraft(value, reason) {
      let next; try { next = value ? validateHandoffProposal(value) : undefined; } catch { next = undefined; }
      const explanation = draftReasons.has(reason) ? reason : value ? 'Check the recording settings: choose 1 or 2 channels, 8000–192000 Hz, a duration up to 30 seconds, and valid destination and caret values.' : 'Return to the WAV editor and check the recording settings.';
      const key = next ? JSON.stringify(next) : `missing:${explanation}`;
      if (key === draftKey) {
        refresh(); draftStatus(next, explanation);
        return;
      }
      draft = next; draftKey = key; draftSince = Date.now(); clearTimeout(draftTimer);
      if (!job) {
        el('proposal').textContent = next ? `Destination: ${next.documentId}, revision ${next.revision} (reported by workspace). ${next.channels} channel(s), ${next.sampleRate} Hz, up to ${next.duration} seconds; ${next.mode} at frame ${next.startFrame}, destination channel ${next.destination + 1}.` : explanation;
      }
      refresh(); draftStatus(next, explanation); if (next) draftTimer = setTimeout(() => { refresh(); draftStatus(next, explanation); }, 800);
    },
    async started() { if (!job) throw Error('Recording request unavailable.'); const current = job; await api({ action: 'progress', id: current.id, state: 'acquiring' }); if (job !== current) throw Error('Recording request was cancelled.'); started = true; },
    failed,
    onCaptureChange(update) {
      if (!job || !started || releasing) return;
      if (update.state === 'review' && !releaseReady) { const current = job; started = false; void api({ action: 'progress', id: current.id, state: 'releasing' }).then(() => { if (job === current) { releaseReady = true; el('proposal').textContent = embedded ? 'Recording finished. Review the waveform, then click Use recording in WAV editor to make Apply recording available.' : 'Recording finished. Review the waveform and release it to the WAV editor.'; refresh(); } }).catch(() => failed('release')); }
      else if (update.state === 'idle' && update.reason?.includes('failed')) void failed('acquisition');
    },
    dispose() { if (disposed) return; disposed = true; clearInterval(timer); clearTimeout(draftTimer); if (connected) void api({ action: 'close' }, true).catch(() => {}); job = undefined; draft = undefined; }
  });
}
