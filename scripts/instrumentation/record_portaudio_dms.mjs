#!/usr/bin/env node
// Interactive engineering capture. This is not started by the Nodevision server or Notebook.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { isAbsolute } from 'node:path';
import { lstat, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { createWavRecordingDocument } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { registerPortAudioCapture } from './PortAudioTrustedCapture.mjs';
import { createPortAudioRecordingControls } from './PortAudioRecordingControls.mjs';

const names = ['device', 'expect-name', 'expect-host-api', 'rate', 'seconds', 'channels', 'output', 'metadata'];
const options = {};
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i]?.replace(/^--/, '');
  if (!process.argv[i]?.startsWith('--') || !names.includes(key) || key in options || !process.argv[i + 1]) throw Error('Expected --device --expect-name --expect-host-api --rate --seconds --channels --output --metadata');
  options[key] = process.argv[i + 1];
}
if (names.some(key => !options[key]) || !isAbsolute(options.output) || !isAbsolute(options.metadata) || options.output === options.metadata) throw Error('Specify all options and distinct absolute new output paths');
const device = Number(options.device), rate = Number(options.rate), seconds = Number(options.seconds), channels = Number(options.channels), frames = Math.round(rate * seconds);
if (!Number.isSafeInteger(device) || device < 0 || !Number.isSafeInteger(rate) || rate < 8000 || rate > 192000 || !Number.isFinite(seconds) || seconds <= 0 || seconds > 30 || ![1, 2].includes(channels) || !Number.isSafeInteger(frames) || frames < 1 || frames * channels > 4_000_000) throw Error('Unsupported capture configuration');
for (const path of [options.output, options.metadata]) {
  try { await lstat(path); throw Error(`Output already exists: ${path}`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('An interactive trusted operator terminal is required');
const script = fileURLToPath(new URL('./microphone_reference.py', import.meta.url));
const enumerate = async () => JSON.parse((await promisify(execFile)('python3', [script, 'list'], { timeout: 5000, maxBuffer: 1024 * 1024 })).stdout);
const listing = await enumerate(), selection = listing.devices?.find(item => item.index === device && item.name === options['expect-name'] && item.host_api === options['expect-host-api']);
if (listing.backend !== 'PortAudio / python-sounddevice' || !selection || selection.max_input_channels < channels) throw Error('Selected endpoint no longer matches the fresh listing');
console.log(`Selected guest endpoint ${device}: ${selection.name} (${selection.host_api}); ${seconds}s, ${rate} Hz, ${channels} channel(s).`);
console.log('This is a standalone same-user engineering process, not a boundary against untrusted same-user code.');
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const answer = await terminal.question('Type RECORD to authorize this one acquisition: '); terminal.close();
if (answer !== 'RECORD') throw Error('Acquisition was not authorized');

const service = createApplicationDeviceService({});
let enrollment, controls, document, interrupted = false;
const interrupt = () => { interrupted = true; controls?.discard().catch(() => {}); };
process.on('SIGINT', interrupt);
async function writeNew(path, bytes) {
  const out = await open(path, 'wx', 0o600);
  try { await out.writeFile(bytes); await out.sync(); } finally { await out.close(); }
}
try {
  enrollment = registerPortAudioCapture(service.trusted, selection, channels);
  const owner = service.trusted.permissionAdmin.createSession('standalone engineering capture');
  const principal = service.trusted.permissionAdmin.createPrincipal(owner, 'interactive operator');
  document = createWavRecordingDocument({ id: 'engineering-capture.wav', bytes: encodeWav({ sampleRate: rate, channels: Array.from({ length: channels }, () => new Float32Array(0)) }), diskRevision: 'new' });
  let resolveResult; const finished = new Promise(resolve => { resolveResult = resolve; });
  const preview = { start: () => 1, append() {}, clear() {} };
  controls = createPortAudioRecordingControls({ enrollment, principal, document, enumerate, preview,
    onChange: update => { if (update.state === 'review' || update.state === 'invalidated' || (update.state === 'idle' && update.reason)) resolveResult(update); } });
  await controls.prepare({ sampleRate: rate, duration: seconds, channels, destination: 0, mode: 'append', startFrame: 0 });
  console.log('Recording now. Ctrl+C cancels.');
  await controls.approve();
  const result = await finished;
  if (interrupted || result.state !== 'review' || result.frames !== frames || result.cleanupStatus !== 'adapter-stop-completed' || result.reason.startsWith('Acquisition failed:')) throw Error(`Capture was not accepted: ${result.reason || 'incomplete or cleanup unconfirmed'}`);
  await controls.apply();
  const wav = Buffer.from(document.snapshot()), sha = createHash('sha256').update(wav).digest('hex');
  const metadata = { kind: 'nodevision.microphone-wav-acquisition', version: 1, wavSha256: sha,
    acquisition: { device_index: device, device_name: selection.name, host_api: selection.host_api, requested_sample_rate: rate, reported_stream_sample_rate: rate,
      channels, frames, sample_format: 'signed 16-bit little-endian interleaved PCM', continuity: 'No PortAudio discontinuity was reported; continuity is not independently verified.', acquisition_path: 'trusted DMS sampled-signal session and recording controller' },
    note: 'Engineering reference metadata is not authenticated.' };
  await writeNew(options.output, wav);
  try { await writeNew(options.metadata, JSON.stringify(metadata, null, 2) + '\n'); }
  catch (error) { throw Error(`WAV was written but metadata was not; preserve or remove it deliberately: ${error.message}`); }
  console.log(JSON.stringify({ output: options.output, metadata: options.metadata, sha256: sha, frames, sampleRate: rate, channels, cleanup: result.cleanupStatus }, null, 2));
} finally {
  process.removeListener('SIGINT', interrupt); await controls?.dispose(); document?.dispose(); enrollment?.dispose(); service.dispose();
}
