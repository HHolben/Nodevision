// Nodevision/ApplicationSystem/Instrumentation/test/GeneratedMediaProbe.mjs
// This test-only module exercises the existing trusted acquisition pipeline with generated browser audio and no physical device.

import { createDeviceRegistry } from '../../public/DeviceManagement/DeviceRegistry.mjs';
import { createDiscoveryReconciler } from '../../public/DeviceManagement/DiscoveryReconcile.mjs';
import { createTrustedMediaBindings } from '../../public/DeviceManagement/TrustedMediaBindings.mjs';
import { createTrustedAcquisitionReviews } from '../../public/DeviceManagement/TrustedAcquisitionReview.mjs';
import { createPermissionManager } from '../../public/DeviceManagement/PermissionManager.mjs';
import { createSampledSignalSessions } from '../../public/DeviceManagement/SampledSignalSessions.mjs';
import { mediaObservation } from '../../public/DeviceManagement/MediaObservations.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { inspectPcm16RecordingFile } from '../../public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';

async function waitForGeneratedSignal(context, stream) {
  const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser(), sink = context.createMediaStreamDestination();
  source.connect(analyser); analyser.connect(sink);
  try {
    const samples = new Float32Array(analyser.fftSize), deadline = performance.now() + 5000;
    while (performance.now() < deadline) {
      analyser.getFloatTimeDomainData(samples);
      if (samples.some(value => Math.abs(value) > .01)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error('Generated audio source did not become active.');
  } finally { source.disconnect(); analyser.disconnect(); sink.stream.getTracks().forEach(track => track.stop()); }
}

async function verifyUnmixedMono(context, stream) {
  await context.audioWorklet.addModule(new URL('./generated-channel-probe.js', location.href));
  const source = context.createMediaStreamSource(stream), sink = context.createMediaStreamDestination();
  const node = new AudioWorkletNode(context, 'nodevision-generated-channel-probe', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 32, channelCountMode: 'max', channelInterpretation: 'discrete' });
  try {
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Generated channel probe timed out.')), 5000);
      node.port.onmessage = event => { clearTimeout(timer); Number.isSafeInteger(event.data?.channels) ? resolve(event.data.channels) : reject(Error('Generated stream channel count is unavailable.')); };
    });
    source.connect(node); node.connect(sink); return await result;
  } finally { source.disconnect(); node.disconnect(); node.port.close(); sink.stream.getTracks().forEach(track => track.stop()); }
}

async function verifyMonoWorklet(context) {
  await context.audioWorklet.addModule(new URL('./MicrophonePcmWorklet.js', location.href));
  const source = context.createBufferSource(), buffer = context.createBuffer(1, 1024, context.sampleRate), sink = context.createMediaStreamDestination();
  buffer.getChannelData(0).set(Float32Array.from({ length: 1024 }, (_, i) => .2 * Math.sin(2 * Math.PI * 440 * i / context.sampleRate))); source.buffer = buffer; source.loop = true;
  const node = new AudioWorkletNode(context, 'nodevision-microphone-pcm', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 32, channelCountMode: 'max', channelInterpretation: 'discrete', processorOptions: { channels: 1, maxFrames: 128 } });
  try {
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Native mono worklet probe timed out.')), 5000);
      node.port.onmessage = event => { clearTimeout(timer); const data = event.data; data?.type === 'batch' && data.channels.length === 1 && data.channels[0].some(value => Math.abs(value) > .01) ? resolve() : reject(Error('Native mono worklet probe failed.')); };
    });
    source.connect(node); node.connect(sink); source.start(); await new Promise(resolve => setTimeout(resolve, 50)); node.port.postMessage({ type: 'start' }); await result;
  } finally { source.stop(); source.disconnect(); node.disconnect(); node.port.close(); sink.stream.getTracks().forEach(track => track.stop()); }
}

export async function runGeneratedMediaProbe(maxFrames = 2048, sampleRate = 48000) {
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 128 || maxFrames > 1440000 || ![44100, 48000].includes(sampleRate)) throw Error('Invalid generated capture configuration');
  const checks = [], check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  if (typeof MediaStreamTrackGenerator !== 'function' || typeof AudioData !== 'function') throw Error('Generated mono track APIs are unavailable.');
  const generator = new AudioContext({ sampleRate }); await generator.resume();
  let stream, track, calls = 0, writes = 0, lastWriteAt = null, writerError = null, monitorSource, monitorAnalyser, monitorSink;
  function newStream() {
    track = new MediaStreamTrackGenerator({ kind: 'audio' }); stream = new MediaStream([track]);
    const writer = track.writable.getWriter(), stop = track.stop.bind(track), settings = track.getSettings.bind(track); let active = true, frame = 0;
    track.stop = () => { active = false; stop(); writer.abort().catch(() => {}); };
    (async () => {
      while (active) {
        const length = Math.round(sampleRate / 100), values = Float32Array.from({ length }, (_, index) => .2 * Math.sin(2 * Math.PI * 440 * (frame + index) / sampleRate));
        const data = new AudioData({ format: 'f32-planar', sampleRate, numberOfFrames: length, numberOfChannels: 1, timestamp: Math.round(frame * 1000000 / sampleRate), data: values });
        frame += length; try { await writer.write(data); writes++; lastWriteAt = performance.now(); } finally { data.close(); }
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    })().catch(error => { if (active) writerError = String(error?.message || error); });
    // Device identity is injected for this generated fixture; channel count is independently checked before acquisition.
    track.getSettings = () => ({ ...settings(), deviceId: 'generated-input', channelCount: 1 });
  }
  newStream();
  const media = new EventTarget(); media.ondevicechange = null;
  media.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'generated-input', label: 'Generated input' }];
  media.getUserMedia = async () => { calls++; return stream; };
  const environment = { isSecureContext: true, AudioContext, AudioWorkletNode, navigator: { mediaDevices: media } };
  const registry = createDeviceRegistry(), provider = registry.admin.registerProvider({ id: 'browser.media', name: 'Browser media', interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  provider.registerAdapter({ id: 'media-endpoints', name: 'Media', interfaceVersion: '1.0' });
  const reconciler = createDiscoveryReconciler(provider, 'media-endpoints'), observation = mediaObservation({ kind: 'audioinput', deviceId: 'generated-input', label: 'Generated input' }, 'unsupported');
  observation.descriptor.channels[0].capabilities[0].support = 'adapter'; reconciler.reconcile([observation], false);
  const device = registry.reader.list()[0], runtimeId = device.descriptor.identity.runtimeId, channelId = device.descriptor.channels[0].id;
  provider.updateState(runtimeId, { ...device.state, revision: device.state.revision + 1, observedAt: device.state.observedAt + 1, connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: [{ id: channelId, availability: 'available' }] });
  const permissions = createPermissionManager(registry.reader), sessions = createSampledSignalSessions(registry.reader, permissions);
  const reviews = createTrustedAcquisitionReviews({ registry: registry.reader, permissions, acquisitions: sessions }), bindings = createTrustedMediaBindings({ registry: registry.reader, reconciler, environment });
  const owner = permissions.admin.createSession('generated test'), principal = permissions.admin.createPrincipal(owner, 'protected test recorder');
  const configuration = { sampleRate, channelIds: [channelId], unit: 'normalized', mode: 'finite', maxFrames, encoding: 'float32' };
  try {
    await waitForGeneratedSignal(generator, stream); const generatedStreamChannels = await verifyUnmixedMono(generator, stream);
    await verifyMonoWorklet(generator); check(true, 'a genuinely mono Web Audio source reaches the production worklet without channel coercion');
    monitorSource = generator.createMediaStreamSource(stream); monitorAnalyser = generator.createAnalyser(); monitorSink = generator.createMediaStreamDestination();
    monitorSource.connect(monitorAnalyser); monitorAnalyser.connect(monitorSink);
    const monitorSamples = new Float32Array(monitorAnalyser.fftSize);
    const binding = await bindings.bind(runtimeId), adapter = binding.createAdapter({ channelIds: [channelId] });
    let rejected = false; try { reviews.prepare({ principal: {}, runtimeId, configuration, adapter }); } catch { rejected = true; }
    check(rejected && calls === 0, 'unissued principal cannot start a review');
    const deniedPrincipal = permissions.admin.createPrincipal(owner, 'denied test');
    const denied = reviews.prepare({ principal: deniedPrincipal, runtimeId, configuration, adapter }); denied.decide('deny');
    check(denied.state === 'denied' && calls === 0, 'denial does not open media');
    let update = () => {}, ready; const completed = new Promise(resolve => { ready = resolve; });
    const captureDiagnostics = { batches:0, firstBatchPeak:null, maxBatchPeak:0, firstBatchAt:null, firstNonzeroFrame:null, firstSourcePeak:null, maxSourcePeak:0, firstTrackState:null, firstAdapterStatus:null, updates:[] };
    const review = reviews.prepare({ principal, runtimeId, configuration, adapter,
      onUpdate: value => { if (captureDiagnostics.updates.length < 12) captureDiagnostics.updates.push({ state:value.state, frames:value.frames, at:performance.now() }); update(value); },
      onSamples: batch => {
        let batchPeak = 0; for (const sample of batch.channels[0]) batchPeak = Math.max(batchPeak, Math.abs(sample));
        monitorAnalyser.getFloatTimeDomainData(monitorSamples);
        let sourcePeak = 0; for (const sample of monitorSamples) sourcePeak = Math.max(sourcePeak, Math.abs(sample));
        if (!captureDiagnostics.batches) {
          captureDiagnostics.firstBatchPeak = batchPeak; captureDiagnostics.firstSourcePeak = sourcePeak;
          captureDiagnostics.firstTrackState = track.readyState; captureDiagnostics.firstAdapterStatus = adapter.status;
          captureDiagnostics.firstBatchAt = performance.now();
        }
        if (batchPeak > .01 && captureDiagnostics.firstNonzeroFrame === null) captureDiagnostics.firstNonzeroFrame = batch.startFrame;
        captureDiagnostics.batches++; captureDiagnostics.maxBatchPeak = Math.max(captureDiagnostics.maxBatchPeak, batchPeak);
        captureDiagnostics.maxSourcePeak = Math.max(captureDiagnostics.maxSourcePeak, sourcePeak);
      },
    });
    check(review.description.channels[0] === channelId && calls === 0, 'review identifies the exact channel before acquisition');
    const capture = review.decide('approve');
    const doc = createWavRecordingDocument({ id: 'generated', bytes: encodeWav({ sampleRate, channels: [new Float32Array(0)] }), diskRevision: 'memory' });
    const controller = createRecordingController(doc, { createSession: options => { update = options.onUpdate; return capture; }, onChange: value => { if (value.state === 'review') ready(); } });
    await controller.start({ sampleRate, duration: maxFrames / sampleRate, channels: 1, destination: 0, mode: 'append', startFrame: 0 });
    if (generatedStreamChannels !== 1) {
      await Promise.race([capture.closed, new Promise((_, reject) => setTimeout(() => reject(Error('Mismatched generated capture did not close')), 6000))]);
      check(capture.state === 'faulted' && /channel count changed or input was lost/.test(capture.reason) && adapter.status.workletChannels === generatedStreamChannels && !doc.isDirty && track.readyState === 'ended', 'generated stream topology mismatch is reported and rejected without coercion or committed samples');
      controller.dispose(); doc.dispose(); review.dispose();
      return { checks, generatedStreamChannels, captureDiagnostics, trackSettings: 'device identity and channel count injected; browser stream topology measured separately; native mono capture not verified' };
    }
    await Promise.race([completed, new Promise((_, reject) => setTimeout(() => reject(Error(`Generated capture timed out: ${capture.state} ${capture.reason}`)), Math.max(6000, maxFrames / sampleRate * 1000 + 10000)))]);
    check(calls === 1 && controller.frames === maxFrames && !doc.isDirty, `generated fixture has ${maxFrames} pending one-channel frames at ${sampleRate} Hz after explicit channel selection`);
    controller.apply(); check(doc.format.frames === maxFrames && doc.undo() && doc.redo(), 'generated PCM applies through shared WAV history');
    const format = inspectPcm16RecordingFile(doc.snapshot()); let peak = 0;
    for (let i = 0; i < format.frames; i++) peak = Math.max(peak, Math.abs(format.view.getInt16(format.data.start + i * format.align, true)));
    if (peak <= 100) throw Error(`generated fixture PCM contains a nonzero signal; diagnostics ${JSON.stringify({ peak, generatorState:generator.state, trackState:track.readyState, writes, lastWriteAt, writerError, adapterStatus:adapter.status, ...captureDiagnostics })}`);
    check(true, 'generated fixture PCM contains a nonzero signal');
    controller.dispose(); doc.dispose(); review.dispose();
    for (const action of ['cancel', 'revoke', 'track-ended']) {
      newStream(); const other = permissions.admin.createPrincipal(owner, `${action} test`), nextAdapter = binding.createAdapter({ channelIds: [channelId] });
      let delivered = 0, nextReview, active;
      nextReview = reviews.prepare({ principal: other, runtimeId, configuration, adapter: nextAdapter, onSamples(batch) {
        delivered++;
        if (batch.startFrame >= Math.min(512, Math.floor(maxFrames / 2))) {
          if (action === 'cancel') active.cancel();
          if (action === 'revoke') nextReview.revoke();
          if (action === 'track-ended') track.dispatchEvent(new Event('ended'));
        }
      } });
      active = nextReview.decide('approve'); await active.start(); await active.closed;
      const partial = action === 'track-ended' ? active.takeResult() : null;
      check(delivered > 1 && active.state !== 'active' && track.readyState === 'ended' && active.cleanupStatus === 'adapter-stop-completed' && (action !== 'track-ended' || partial.frames > 0), `${action} during generated acquisition stops delivery and cleans up${partial ? ' with partial recovery' : ''}`);
      nextReview.dispose(); permissions.admin.disposePrincipal(other);
    }
    newStream(); let releaseStream, notifyRequest;
    const requested = new Promise(resolve => { notifyRequest = resolve; });
    media.getUserMedia = () => { notifyRequest(); return new Promise(resolve => { releaseStream = () => resolve(stream); }); };
    const waitingPrincipal = permissions.admin.createPrincipal(owner, 'startup cancellation test');
    const waitingReview = reviews.prepare({ principal: waitingPrincipal, runtimeId, configuration, adapter: binding.createAdapter({ channelIds: [channelId] }) });
    const waiting = waitingReview.decide('approve'), starting = waiting.start();
    await Promise.race([requested, new Promise((_, reject) => setTimeout(() => reject(Error('Generated request did not start')), 5000))]);
    const cancelled = waiting.cancel(); releaseStream(); await starting; await cancelled;
    check(waiting.state === 'cancelled' && track.readyState === 'ended' && waiting.cleanupStatus === 'adapter-stop-completed', 'cancellation during startup stops the late generated stream');
    waitingReview.dispose(); permissions.admin.disposePrincipal(waitingPrincipal);
    return { checks, generatedStreamChannels, captureDiagnostics, trackSettings: 'device identity and channel count injected for generated fixture; browser stream topology measured separately' };
  } finally { monitorSource?.disconnect(); monitorAnalyser?.disconnect(); monitorSink?.stream.getTracks().forEach(item => item.stop()); stream?.getTracks().forEach(item => item.stop()); reviews.dispose(); sessions.dispose(); bindings.dispose(); permissions.dispose(); registry.admin.dispose(); await generator.close(); }
}
