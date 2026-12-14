// Nodevision/scripts/inst021-p2/clocked-adapter-integration.mjs
// Exercise the production PortAudio adapter with a clocked, hardware-free ALSA endpoint.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createNativePortAudioDiscovery } from '../../ApplicationSystem/Instrumentation/native/NativePortAudioDiscovery.mjs';
import { createNativeAcquisitionService } from '../../ApplicationSystem/Instrumentation/native/NativeAcquisitionService.mjs';
import { createLinuxQualificationPortAudio } from '../../ApplicationSystem/Instrumentation/native/LinuxQualificationPortAudio.mjs';
import { createLinuxNativeUsbAudio } from '../../ApplicationSystem/Instrumentation/native/LinuxNativeUsbAudio.mjs';

const execute = promisify(execFile), root = fileURLToPath(new URL('../../', import.meta.url));
const source = join(root, 'scripts/inst021-p2/clocked-pcm.c');
const worker = join(root, 'scripts/instrumentation/portaudio_stream_worker.py');
const enumeration = join(root, 'scripts/instrumentation/microphone_reference.py');
const bootstrap = 'import runpy,sys; sys.path[:0]=[sys.argv[1],sys.argv[2]] if sys.argv[2] else [sys.argv[1]]; sys.argv=sys.argv[3:]; runpy.run_path(sys.argv[0],run_name="__main__")';
const python = (script, args) => ['-I', '-c', bootstrap, join(root, 'scripts/instrumentation'), process.env.NV_P2_PYTHON_DEPS || '', script, ...args];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function absent(path) { try { await lstat(path); return false; } catch (error) { if (error.code === 'ENOENT') return true; throw error; } }

async function main() {
  if (!await absent('/dev/snd') || !await absent('/dev/dsp')) throw Error('A machine without physical audio device nodes is required.');
  const include = process.env.NV_P2_ALSA_INCLUDE;
  if (include && (!include.startsWith('/') || resolve(include) !== include)) throw Error('NV_P2_ALSA_INCLUDE must be an absolute normalized path.');
  const directory = await mkdtemp(join(tmpdir(), 'nv-p2-clocked-'));
  let provider, service, connection; const children = [];
  try {
    const plugin = join(directory, 'libasound_module_pcm_nvclock.so'), config = join(directory, 'alsa.conf');
    await execute('/usr/bin/gcc', ['-std=c11', '-D_POSIX_C_SOURCE=200809L', '-DPIC', '-Wall', '-Wextra', '-Werror', '-fPIC', '-shared',
      ...(include ? ['-I', include] : []), source, '-Wl,-z,relro,-z,now', '-l:libasound.so.2', '-o', plugin], { timeout: 30000 });
    const usbFixture = process.env.NV_P2_TEST_USB_BINDING === '1', endpointName = usbFixture ? 'nv_usb_capture' : 'nv_p2_clocked';
    await writeFile(config, `pcm.${endpointName} { type nvclock hint { show on description "Nodevision P2 clocked synthetic input" } }\n`, { mode: 0o600 });
    const env = { PATH: '/usr/bin:/bin', LANG: 'C', ALSA_CONFIG_PATH: config, ALSA_PLUGIN_DIR: directory };
    const enumerate = async () => {
      const { stdout } = await execute('/usr/bin/python3', python(enumeration, ['list']), { env, timeout: 5000, maxBuffer: 1024 * 1024 });
      const inventory = JSON.parse(stdout);
      if (inventory.devices.length !== 1 || inventory.devices[0].name !== endpointName || inventory.devices[0].host_api !== 'ALSA' || inventory.devices[0].max_input_channels !== 2 || inventory.devices[0].max_output_channels !== 0 || inventory.devices[0].default_sample_rate !== 48000) throw Error('Unexpected ALSA inventory; refusing capture.');
      return inventory;
    };
    const formatCheck = join(directory, 'check-formats.py');
    await writeFile(formatCheck, 'import sounddevice as audio\nfor rate, channels in [(44100, 2), (48000, 3)]:\n try: audio.check_input_settings(device=0, samplerate=rate, channels=channels, dtype="int16")\n except Exception: continue\n raise RuntimeError("Unsupported format was accepted")\n', { mode: 0o600 });
    await execute('/usr/bin/python3', python(formatCheck, []), { env, timeout: 5000 });
    const spawnProcess = (command, args, options) => {
      if (command !== 'python3' || args[0] !== worker || options?.stdio?.join(',') !== 'pipe,pipe,pipe') throw Error('Unexpected worker invocation.');
      const child = spawn('/usr/bin/python3', python(worker, args.slice(1)), { env, stdio: ['pipe', 'pipe', 'pipe'] });
      children.push(child); return child;
    };
    const gate = { qualificationAudio: true, environment: {}, async assertCurrent() {
      if (!await absent('/dev/snd') || !await absent('/dev/dsp')) throw Error('Audio device appeared during qualification.');
    } };
    let physical = { node: '/dev/snd/pcmC2D0c', nodeDevice: 1, nodeInode: 2, deviceNumber: 3, nodeOwnerUid: 0, controlNode: '/dev/snd/controlC2', controlDevice: 1, controlInode: 4, controlNumber: 5, controlOwnerUid: 0, controlGroupId: 456, controlMode: 0o660, controlAcl: 'restricted', usbPath: '/sys/devices/usb1/1-1', interfacePath: '/sys/devices/usb1/1-1/1-1:1.0', driver: 'snd-usb-audio', busNumber: 1, usbDeviceNumber: 4, descriptorSha256: 'a'.repeat(64), vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', cardIndex: 2, device: 0, groupId: 456, mode: 0o660, acl: 'restricted' };
    const makePortAudio = options => {
      assert.equal(options.alsaConfig, usbFixture ? '/etc/nodevision-instrumentation/usb-audio-alsa.conf' : '/etc/nodevision-instrumentation/p2-clocked-alsa.conf');
      if (!usbFixture) assert.equal(options.pluginDirectory, '/opt/nodevision-instrumentation/p2-audio');
      return createNativePortAudioDiscovery({ enumerate, spawnProcess, workerPath: worker, monitorFactory: options.monitorFactory });
    };
    if (usbFixture) {
      gate.usbAudioPolicy = { vendor: '1234', product: 'abcd', serial: 'TEST-1', cardId: 'USB1', device: 0, groupId: 456 };
      gate.protectedUid = 111; gate.ordinaryUid = 222;
      provider = createLinuxNativeUsbAudio({ gate, discovery: { observe: async () => physical }, makePortAudio, intervalMs: 200 });
    } else provider = createLinuxQualificationPortAudio({ gate, makePortAudio });
    service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({ id: 'qualification-fixture' }), authorize: () => true,
      reviewEnrollment: () => true, review: () => true, enrollDevice: ({ candidate, signal }) => provider.enroll({ source: candidate.id, instanceId: candidate.instanceId, signal }),
      releasePolicy: { review: () => true, authorizeNow: () => true } });
    connection = await service.connect({});
    const candidates = await connection.discover(); assert.equal(candidates.length, 1);
    const [choice] = await connection.enroll({ source: candidates[0].id, instanceId: candidates[0].instanceId });
    assert.equal(choice.availability, 'available'); assert.equal(choice.channels.length, 2);
    let peakRss = process.memoryUsage().rss, peakWorkerRss = 0;
    async function sampleWorkerMemory() {
      for (const child of children) {
        if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
        try {
          const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(await readFile(`/proc/${child.pid}/status`, 'utf8'));
          if (match) peakWorkerRss = Math.max(peakWorkerRss, Number(match[1]) * 1024);
        } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error; }
      }
    }
    async function statusUntil(predicate, timeout = 12000) {
      const deadline = performance.now() + timeout;
      while (performance.now() < deadline) {
        const status = await connection.status(); peakRss = Math.max(peakRss, process.memoryUsage().rss); await sampleWorkerMemory();
        if (status.state === 'faulted') throw Error(`Capture fault: ${status.reason}`);
        if (predicate(status)) return status;
        await pause(20);
      }
      throw Error('Capture did not reach the expected state.');
    }
    async function prepare(channels, duration) {
      await connection.prepare({ source: choice.id, instanceId: choice.instanceId, channels: Array.from({ length: channels }, (_, i) => i), settings: { sampleRate: 48000, duration } });
      const started = performance.now(); await connection.start(); return started;
    }
    async function result(expectedFrames, channels) {
      await connection.releaseResult({ documentId: 'Notebook/qualification.wav', revision: 0 });
      const header = await connection.openResult(); assert.equal(header.frames, expectedFrames); assert.equal(header.sampleRate, 48000); assert.equal(header.channelIds.length, channels);
      for (let offset = 0; offset < expectedFrames; offset += 8192) {
        const count = Math.min(8192, expectedFrames - offset), part = await connection.readResult({ offset, frames: count });
        assert.equal(part.offset, offset); assert.equal(part.channels.length, channels);
        for (let index = 0; index < count; index++) {
          const frame = offset + index;
          assert.equal(part.channels[0][index], (((frame & 511) << 5) - 8192) / 32768, `left frame ${frame}`);
          if (channels === 2) assert.equal(part.channels[1][index], ((((7 * frame) & 511) << 5) - 8192) / 32768, `right frame ${frame}`);
        }
      }
      await connection.disposeSession();
    }
    const durations = [], intermediate = [];
    for (let run = 0; run < 2; run++) {
      const started = await prepare(2, 5);
      const progress = await statusUntil(state => state.frames >= 48000);
      intermediate.push({ frames: progress.frames, elapsedSeconds: (performance.now() - started) / 1000 });
      assert.ok(intermediate.at(-1).elapsedSeconds > .7 && intermediate.at(-1).elapsedSeconds < 3);
      const completed = await statusUntil(state => state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed');
      const elapsed = (performance.now() - started) / 1000; durations.push(elapsed);
      assert.equal(completed.frames, 240000); assert.ok(elapsed >= 4.7 && elapsed <= 8.5, `unexpected elapsed time ${elapsed}`);
      await result(240000, 2);
    }
    let started = await prepare(1, 1);
    let completed = await statusUntil(state => state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed');
    assert.equal(completed.frames, 48000); assert.ok((performance.now() - started) / 1000 >= .8); await result(48000, 1);
    started = await prepare(2, 5); await statusUntil(state => state.frames >= 24000);
    await connection.stop(); completed = await connection.status();
    assert.equal(completed.state, 'completed'); assert.equal(completed.cleanupStatus, 'adapter-stop-completed');
    assert.ok(completed.frames >= 24000 && completed.frames < 240000); const stoppedFrames = completed.frames;
    await result(stoppedFrames, 2);
    await prepare(2, 5); await statusUntil(state => state.frames >= 12000); await connection.cancel(); await assert.rejects(connection.openResult());
    assert.ok(children.every(child => child.exitCode !== null || child.signalCode !== null), 'worker process survived cleanup');
    await prepare(2, 5); await statusUntil(state => state.frames >= 12000);
    children.at(-1).kill('SIGKILL');
    let fault;
    for (let i = 0; i < 200; i++) {
      fault = await connection.status(); if (fault.state === 'faulted') break; await pause(20);
    }
    assert.equal(fault.state, 'faulted'); assert.match(fault.reason, /ACQUISITION_WORKER_FAILURE/);
    await assert.rejects(connection.releaseResult({ documentId: 'Notebook/qualification.wav', revision: 0 }));
    for (let i = 0; i < 200 && children.some(child => child.exitCode === null && child.signalCode === null); i++) await pause(10);
    assert.ok(children.every(child => child.exitCode !== null || child.signalCode !== null), 'worker process survived forced-failure cleanup');
    assert.ok(peakRss < 256 * 1024 * 1024, `Node RSS exceeded 256 MiB: ${peakRss}`);
    assert.ok(peakWorkerRss > 0 && peakWorkerRss < 128 * 1024 * 1024, `Worker RSS unavailable or exceeded 128 MiB: ${peakWorkerRss}`);
    return { passed: true, scope: `${usbFixture ? 'USB binding with fixture identity' : 'qualification provider'}, real PortAudio adapter and worker; fixture gate, authentication and review`, stereoFrames: 240000,
      channels: 2, sampleRate: 48000, runs: durations, progress: intermediate, monoFrames: 48000, stoppedFrames, cancellation: 'passed',
      unsupportedFormats: 'rejected', workerFailure: 'rejected', peakNodeRssBytes: peakRss, peakWorkerRssBytes: peakWorkerRss };
  } finally {
    await connection?.close().catch(() => {}); await service?.shutdown().catch(() => {}); provider?.dispose();
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await rm(directory, { recursive: true, force: true });
  }
}

try { console.log(JSON.stringify(await main())); }
catch (error) { console.error(JSON.stringify({ passed: false, error: error.stack || String(error) })); process.exitCode = 1; }
