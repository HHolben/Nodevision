// Nodevision/ApplicationSystem/public/DeviceManagement/PortAudioStreamAdapter.mjs
// This module adapts the trusted PortAudio worker protocol to sampled signal sessions.
const providerId = 'engineering.portaudio.capture', adapterId = 'pcm-input';

export function createPortAudioStreamAdapter({ runtimeId, selection, channelIds, spawnProcess, workerPath = 'portaudio_stream_worker.py' } = {}) {
  if (typeof runtimeId !== 'string' || !runtimeId || !Number.isSafeInteger(selection?.index) || selection.index < 0 ||
      typeof selection.name !== 'string' || !selection.name || typeof selection.host_api !== 'string' || !selection.host_api ||
      !Array.isArray(channelIds) || ![1, 2].includes(channelIds.length) || channelIds.some(id => typeof id !== 'string' || !id) || new Set(channelIds).size !== channelIds.length || typeof spawnProcess !== 'function' || typeof workerPath !== 'string' || !workerPath) throw TypeError('Invalid PortAudio selection');
  selection = Object.freeze({ index: selection.index, name: selection.name, host_api: selection.host_api });
  const ids = [...channelIds]; let used = false, report = Object.freeze({ state: 'idle' });
  return Object.freeze({
    providerId, adapterId,
    get status() { return report; },
    validate(config, device) {
      if (device?.descriptor?.identity?.runtimeId !== runtimeId || device.descriptor.identity.providerId !== providerId || device.adapterId !== adapterId ||
          config.unit !== 'normalized' || config.encoding !== 'float32' || config.channelIds.length !== ids.length || config.channelIds.some((id, i) => id !== ids[i]) ||
          config.sampleRate < 8000 || config.sampleRate > 192000 || config.maxFrames / config.sampleRate > 30) throw Error('Unsupported PortAudio configuration or endpoint');
    },
    start({ config, signal, onBatch, onError }) {
      if (used || signal.aborted) throw Error('PortAudio adapter is unavailable or already used');
      used = true; report = Object.freeze({ state: 'starting' });
      const args = [workerPath, '--device', String(selection.index), '--expect-name', selection.name, '--expect-host-api', selection.host_api,
        '--frames', String(config.maxFrames), '--rate', String(config.sampleRate), '--channels', String(ids.length)];
      // The worker watches this pipe for EOF so a lost parent cancels acquisition.
      const child = spawnProcess('python3', args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let text = '', stderr = '', frames = 0, sequence = 0, ready = false, complete = false, fault, closed = false, cancelled = false, interrupted = false, finalBatch, escalation;
      let resolveStart, rejectStart, resolveClose, rejectClose;
      const started = new Promise((resolve, reject) => { resolveStart = resolve; rejectStart = reject; });
      const closing = new Promise((resolve, reject) => { resolveClose = resolve; rejectClose = reject; });
      // The DMS owner can observe start and cleanup independently.
      closing.catch(() => {});
      function interrupt() {
        if (closed || interrupted) return;
        interrupted = true; child.kill('SIGINT');
        escalation = setTimeout(() => { if (!closed) child.kill('SIGKILL'); }, 3000);
      }
      function fail(message) {
        if (fault) return;
        fault = new Error(`ACQUISITION_WORKER_FAILURE: ${message}`); fault.discardSamples = true;
        if (ready) onError(fault);
        interrupt();
      }
      function abort() {
        cancelled = true;
        if (!complete) interrupt();
      }
      function message(line) {
        let value; try { value = JSON.parse(line); } catch { return fail('Invalid PortAudio worker message'); }
        if (value.type === 'ready' && !ready && !complete) {
          if (value.rate !== config.sampleRate || value.channels !== ids.length) return fail('PortAudio negotiated an unexpected format');
          ready = true; report = Object.freeze({ state: 'active', sampleRate: value.rate, channels: value.channels });
          resolveStart({ stop }); return;
        }
        if (value.type === 'pcm' && ready && !complete && !fault && !cancelled) {
          if (typeof value.data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.data)) return fail('Invalid PortAudio PCM encoding');
          const pcm = Uint8Array.from(atob(value.data), character => character.charCodeAt(0)), view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength), align = ids.length * 2, count = pcm.length / align;
          if (!Number.isSafeInteger(count) || count < 1 || pcm.length > 65536 || frames + count > config.maxFrames) return fail('Invalid PortAudio PCM block');
          const channels = ids.map((_, channel) => Float32Array.from({ length: count }, (_, i) => view.getInt16(i * align + channel * 2, true) / 32768));
          const startFrame = frames; frames += count;
          const batch = { sequence: sequence++, startFrame, sampleRate: config.sampleRate, unit: 'normalized', encoding: 'float32', channelIds: [...ids], channels };
          // Do not let the DMS session complete until the worker has closed the stream successfully.
          if (frames === config.maxFrames) finalBatch = batch; else onBatch(batch);
          return;
        }
        if (value.type === 'complete' && ready && !complete && !fault) {
          if (frames !== config.maxFrames || value.report?.frames !== frames || value.report?.reported_stream_sample_rate !== config.sampleRate || value.report?.channels !== ids.length) return fail('Incomplete PortAudio acquisition');
          if (!finalBatch) return fail('PortAudio final batch missing');
          complete = true; report = Object.freeze({ state: 'closing', ...value.report }); return;
        }
        if (value.type === 'error' && cancelled && value.message === 'Capture cancelled') { report = Object.freeze({ state: 'cancelled' }); return; }
        if (value.type === 'error') return fail(`PortAudio acquisition failed: ${String(value.message).slice(0, 256)}`);
        fail('Unexpected PortAudio worker message');
      }
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        text += chunk;
        if (text.length > 100000 && !text.includes('\n')) return fail('PortAudio worker message exceeds limit');
        let end; while ((end = text.indexOf('\n')) !== -1) { const line = text.slice(0, end); text = text.slice(end + 1); if (line.length > 100000) fail('PortAudio worker message exceeds limit'); else message(line); }
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2048); });
      child.once('error', error => { fail(`PortAudio worker could not start: ${error.message}`); });
      child.once('close', (code, sig) => {
        closed = true; clearTimeout(escalation); signal.removeEventListener('abort', abort);
        if (!ready) {
          const detail = stderr.replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
          const error = fault || Error(`ACQUISITION_WORKER_FAILURE: PortAudio worker stopped before becoming ready${detail ? `: ${detail}` : ''}`);
          error.discardSamples = true;
          if (!(cancelled && report.state === 'cancelled')) error.cleanupFailed = true;
          rejectStart(error);
        }
        if (text || (!complete && !(cancelled && report.state === 'cancelled')) || (complete && (code !== 0 || sig))) {
          if (!fault) fail('PortAudio worker exited without confirmed cleanup');
          report = Object.freeze({ state: 'cleanup-unconfirmed' }); rejectClose(fault || Error('PortAudio cleanup unconfirmed'));
        } else {
          resolveClose();
          // A complete message alone is not proof that the worker exited cleanly.
          // Deliver the final batch only after the process has confirmed cleanup.
          if (complete && !fault && !cancelled && finalBatch) {
            report = Object.freeze({ ...report, state: 'closed' });
            onBatch(finalBatch); finalBatch = null;
          }
        }
      });
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
      async function stop() {
        if (!closed && !complete) { cancelled = true; interrupt(); }
        let timer;
        try { await Promise.race([closing, new Promise((_, reject) => { timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error('PortAudio worker cleanup timed out')); }, 3000); })]); }
        finally { clearTimeout(timer); }
      }
      return started;
    }
  });
}
