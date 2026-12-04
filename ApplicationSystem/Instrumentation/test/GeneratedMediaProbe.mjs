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

export async function runGeneratedMediaProbe(maxFrames = 2048, sampleRate = 48000) {
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 128 || maxFrames > 1440000 || ![44100, 48000].includes(sampleRate)) throw Error('Invalid generated capture configuration');
  const checks = [], check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const generator = new AudioContext({ sampleRate }), oscillator = generator.createOscillator();
  oscillator.frequency.value = 440; oscillator.start(); await generator.resume();
  let stream, track, calls = 0;
  function newStream() {
    const destination = generator.createMediaStreamDestination(); destination.channelCount = 1; oscillator.connect(destination);
    stream = destination.stream; track = stream.getAudioTracks()[0]; const settings = track.getSettings.bind(track);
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
    const binding = await bindings.bind(runtimeId), adapter = binding.createAdapter({ channelIds: [channelId] });
    let rejected = false; try { reviews.prepare({ principal: {}, runtimeId, configuration, adapter }); } catch { rejected = true; }
    check(rejected && calls === 0, 'unissued principal cannot start a review');
    const deniedPrincipal = permissions.admin.createPrincipal(owner, 'denied test');
    const denied = reviews.prepare({ principal: deniedPrincipal, runtimeId, configuration, adapter }); denied.decide('deny');
    check(denied.state === 'denied' && calls === 0, 'denial does not open media');
    let update = () => {}, ready; const completed = new Promise(resolve => { ready = resolve; });
    const review = reviews.prepare({ principal, runtimeId, configuration, adapter, onUpdate: value => update(value) });
    check(review.description.channels[0] === channelId && calls === 0, 'review identifies the exact channel before acquisition');
    const capture = review.decide('approve');
    const doc = createWavRecordingDocument({ id: 'generated', bytes: encodeWav({ sampleRate, channels: [new Float32Array(0)] }), diskRevision: 'memory' });
    const controller = createRecordingController(doc, { createSession: options => { update = options.onUpdate; return capture; }, onChange: value => { if (value.state === 'review') ready(); } });
    await controller.start({ sampleRate, duration: maxFrames / sampleRate, channels: 1, destination: 0, mode: 'append', startFrame: 0 });
    await Promise.race([completed, new Promise((_, reject) => setTimeout(() => reject(Error(`Generated capture timed out: ${capture.state} ${capture.reason}`)), Math.max(6000, maxFrames / sampleRate * 1000 + 10000)))]);
    check(calls === 1 && controller.frames === maxFrames && !doc.isDirty, `generated mono PCM has ${maxFrames} pending frames at ${sampleRate} Hz`);
    controller.apply(); check(doc.format.frames === maxFrames && doc.undo() && doc.redo(), 'generated PCM applies through shared WAV history');
    const format = inspectPcm16RecordingFile(doc.snapshot()); let peak = 0;
    for (let i = 0; i < format.frames; i++) peak = Math.max(peak, Math.abs(format.view.getInt16(format.data.start + i * format.align, true)));
    check(peak > 100, 'generated mono PCM contains a nonzero signal');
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
    return { checks };
  } finally { reviews.dispose(); sessions.dispose(); bindings.dispose(); permissions.dispose(); registry.admin.dispose(); oscillator.stop(); await generator.close(); }
}
