// Private process-pipe endpoint for the explicitly operated native engineering window.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { lstat, open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { registerPortAudioCapture } from './PortAudioTrustedCapture.mjs';
import { createPortAudioRecordingControls } from './PortAudioRecordingControls.mjs';
import { createNativePreviewBridge } from './NativePreviewBridge.mjs';
import { pinAlsaBusyInput } from './AlsaBusyInputWitness.mjs';

const script = fileURLToPath(new URL('./microphone_reference.py', import.meta.url));
const outputDirectory = fileURLToPath(new URL('../../ApplicationSystem/build/inst019-private/', import.meta.url));
export const enumeratePortAudio = async () => {
  const { stdout } = await promisify(execFile)('python3', [script, 'list'], { timeout: 5000, maxBuffer: 1024 * 1024 });
  try { return JSON.parse(stdout); }
  catch (error) { throw Error(`MALFORMED_DISCOVERY: Invalid JSON: ${error.message}`, { cause: error }); }
};

export function createNativeRecordingEngine({ send, enumerate = enumeratePortAudio, spawnProcess, playProcess = spawn, directory = outputDirectory } = {}) {
  if (typeof send !== 'function') throw Error('Native event receiver required');
  const service = createApplicationDeviceService({});
  const owner = service.trusted.permissionAdmin.createSession('standalone graphical engineering capture');
  const principal = service.trusted.permissionAdmin.createPrincipal(owner, 'interactive operator');
  let choices = [], enrollment, controls, document, selection, settings, lastUpdate, saved, disposed = false, lastProgress = 0, activeWorker, busyWitness;
  const emit = event => { try { send(event); } catch { /* Window errors cannot alter ownership. */ } };
  const preview = createNativePreviewBridge(emit);
  const trackedSpawn = (command, args, options) => {
    const child = (spawnProcess || spawn)(command, args, options);
    activeWorker = child;
    emit({ event: 'worker', status: 'started', pid: child.pid });
    child.once('error', error => emit({ event: 'worker', status: 'error', reason: error.message }));
    child.once('close', (code, signal) => { if (activeWorker === child) activeWorker = null; emit({ event: 'worker', status: 'closed', code, signal }); });
    return child;
  };
  async function reset() {
    try { if (controls) await controls.dispose(); }
    finally { controls = null; enrollment?.dispose(); enrollment = null; document?.dispose(); document = null; }
  }
  async function list() {
    if (controls && controls.state !== 'idle') throw Error('Finish or discard the current recording first');
    choices = [];
    const value = await enumerate();
    if (value?.backend !== 'PortAudio / python-sounddevice' || !Array.isArray(value.devices)) throw Error('PortAudio discovery failed');
    choices = value.devices.filter(item => item.max_input_channels > 0);
    return choices;
  }
  async function prepare({ index, sampleRate, duration, channels }) {
    if (disposed) throw Error('Window is closed');
    if (controls && controls.state !== 'idle') throw Error('Finish or discard the current recording first');
    if (![1, 2].includes(channels) || !Number.isSafeInteger(index) || !Number.isSafeInteger(sampleRate) || !Number.isFinite(duration)) throw Error('Invalid recording settings');
    const chosen = choices.find(item => item.index === index);
    if (!chosen || chosen.max_input_channels < channels) throw Error('Refresh and select an input with sufficient channels');
    await reset(); saved = null; lastUpdate = null; selection = chosen; settings = { sampleRate, duration, channels };
    busyWitness = await pinAlsaBusyInput(selection);
    enrollment = registerPortAudioCapture(service.trusted, selection, channels);
    document = createWavRecordingDocument({ id: 'native-engineering.wav', bytes: encodeWav({ sampleRate, channels: Array.from({ length: channels }, () => new Float32Array(0)) }), diskRevision: 'new' });
    controls = createPortAudioRecordingControls({ enrollment, principal, document, enumerate, verifyBusyInput: () => busyWitness?.verify(activeWorker) ?? false, preview, spawnProcess: trackedSpawn,
      onChange(update) { if (update.event === 'verification') { emit(update); return; } lastUpdate = update; const now = Date.now(); if (update.state !== 'recording' || now - lastProgress >= 250) { lastProgress = now; emit({ event: 'state', ...update }); } } });
    return controls.prepare({ ...settings, destination: 0, mode: 'append', startFrame: 0 });
  }
  async function writeNew(path, bytes) {
    const file = await open(path, 'wx', 0o600);
    try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
  }
  async function save() {
    if (!document || !document.format.frames || controls?.state !== 'idle') throw Error('Apply the recording before saving');
    const dir = await lstat(directory);
    if (!dir.isDirectory() || dir.isSymbolicLink() || dir.uid !== process.getuid() || (dir.mode & 0o077)) throw Error('Private recording directory must be owned by this user and inaccessible to other users');
    const basename = `native-${randomBytes(12).toString('hex')}`, wavPath = join(directory, `${basename}.wav`), metadataPath = join(directory, `${basename}.json`);
    let sha;
    await document.save(async ({ bytes }) => { const wav = Buffer.from(bytes); sha = createHash('sha256').update(wav).digest('hex'); await writeNew(wavPath, wav); return { diskRevision: sha }; });
    const metadata = { kind: 'nodevision.microphone-wav-acquisition', version: 1, wavSha256: sha,
      acquisition: { device_index: selection.index, device_name: selection.name, host_api: selection.host_api, requested_sample_rate: settings.sampleRate,
        reported_stream_sample_rate: settings.sampleRate, channels: settings.channels, frames: document.format.frames, sample_format: 'signed 16-bit little-endian interleaved PCM',
        continuity: 'No PortAudio discontinuity was reported; continuity is not independently verified.', acquisition_path: 'trusted DMS sampled-signal session and recording controller' },
      note: 'Engineering reference metadata is not authenticated.' };
    try { await writeNew(metadataPath, JSON.stringify(metadata, null, 2) + '\n'); }
    catch (error) { throw Error(`WAV saved at ${wavPath}, but metadata failed: ${error.message}`); }
    saved = { wavPath, metadataPath, sha }; return { ...saved, format: document.format };
  }
  async function reopen() {
    if (!saved) throw Error('Save a recording first');
    const bytes = await readFile(saved.wavPath), sha = createHash('sha256').update(bytes).digest('hex');
    if (sha !== saved.sha) throw Error('Saved WAV changed since this window wrote it');
    const reopened = createWavRecordingDocument({ id: 'reopened.wav', bytes: Uint8Array.from(bytes).buffer, diskRevision: sha });
    try { return { ...saved, format: reopened.format }; } finally { reopened.dispose(); }
  }
  async function play() {
    await reopen();
    await new Promise((resolve, reject) => { const child = playProcess('paplay', [saved.wavPath], { stdio: 'ignore' }); child.once('error', reject); child.once('close', code => code === 0 ? resolve() : reject(Error(`Playback failed (${code})`))); });
    return { played: true };
  }
  return Object.freeze({
    list, prepare,
    async approve() { if (!controls) throw Error('No review'); await controls.approve(); },
    deny() { if (!controls) throw Error('No review'); controls.deny(); },
    async stop() { if (!controls) throw Error('No recording'); await controls.stop(); },
    async discard() { if (controls) await controls.discard(); },
    async apply() {
      if (!controls || lastUpdate?.state !== 'review' || lastUpdate.reason?.startsWith('Acquisition failed:') || lastUpdate.frames !== Math.round(settings.sampleRate * settings.duration) || lastUpdate.cleanupStatus !== 'adapter-stop-completed') throw Error('A complete capture and confirmed device cleanup are required');
      const edit = await controls.apply(); return { edit, format: document.format, cleanup: lastUpdate.cleanupStatus };
    }, save, reopen, play,
    async dispose() { if (disposed) return; disposed = true; try { await reset(); } finally { service.dispose(); } }
  });
}
