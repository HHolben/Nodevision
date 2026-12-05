// Nodevision/ApplicationSystem/Instrumentation/test/FakeBrowserMicrophoneProbe.mjs
// This test-only module exercises browser fake media through existing device authorization, binding, acquisition, and WAV components.

import { createApplicationDeviceService } from '../../public/DeviceManagement/ApplicationDeviceService.mjs';
import { mediaAuthorizationOperation } from '../../public/DeviceManagement/MediaAuthorization.mjs';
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

function inspectSignal(bytes) {
  const format = inspectPcm16RecordingFile(bytes), start = Math.min(2048, Math.floor(format.frames / 4)), count = Math.min(24000, format.frames - start);
  return Array.from({ length: format.channels }, (_, channel) => {
    let peak = 0, sum440 = 0, cos440 = 0, sum880 = 0, cos880 = 0;
    for (let i = 0; i < count; i++) {
      const value = format.view.getInt16(format.data.start + (start + i) * format.align + channel * 2, true) / 32768;
      peak = Math.max(peak, Math.abs(value));
      sum440 += value * Math.sin(2 * Math.PI * 440 * i / format.rate); cos440 += value * Math.cos(2 * Math.PI * 440 * i / format.rate);
      sum880 += value * Math.sin(2 * Math.PI * 880 * i / format.rate); cos880 += value * Math.cos(2 * Math.PI * 880 * i / format.rate);
    }
    return { peak, hz440: Math.hypot(sum440, cos440) / count, hz880: Math.hypot(sum880, cos880) / count };
  });
}

export async function runFakeBrowserMicrophoneProbe(maxFrames = 128, channelCount = 2, sampleRate = 48000) {
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 128 || maxFrames > 1440000 || ![1, 2].includes(channelCount) || ![44100, 48000].includes(sampleRate)) throw Error('Invalid fake capture configuration');
  const checks = [], check = (ok, label) => { if (!ok) throw Error(label); checks.push(label); };
  const actual = navigator.mediaDevices, media = new EventTarget(); let calls = 0, lastStream;
  media.ondevicechange = null; media.enumerateDevices = () => actual.enumerateDevices();
  media.getUserMedia = async constraints => { calls++; lastStream = await actual.getUserMedia(constraints); return lastStream; };
  const environment = { isSecureContext, AudioContext, AudioWorkletNode, document, navigator: { mediaDevices: media, userActivation: navigator.userActivation } };
  const application = createApplicationDeviceService(environment), admin = application.trusted.permissionAdmin;
  const appOwner = admin.createSession('fake media test'), appPrincipal = admin.createPrincipal(appOwner, 'fake media recorder');
  let registry, permissions, sessions, reviews, bindings;
  try {
    check((await application.trusted.authorizeMedia(appPrincipal, 'audio')).status === 'denied' && calls === 0, 'browser discovery requires a DMS grant');
    const request = application.consumer.permissions.request(appPrincipal, mediaAuthorizationOperation('audio'), { duration: 'once' });
    admin.decide(request, 'granted');
    check((await application.trusted.authorizeMedia(appPrincipal, 'audio')).status === 'platform-granted' && calls === 1 && lastStream.getTracks().every(track => track.readyState === 'ended'), 'browser fake-media authorization stops temporary discovery tracks');
    const discoveryChannels = lastStream.getAudioTracks()[0]?.getSettings().channelCount;
    check(Number.isSafeInteger(discoveryChannels) && discoveryChannels >= 1 && discoveryChannels <= 2, 'fake discovery reports a bounded channel count');
    // Discovery alone does not guarantee the eventual processed capture configuration.
    const endpoints = await actual.enumerateDevices(), selected = endpoints.find(item => item.kind === 'audioinput' && item.deviceId && !['default', 'communications'].includes(item.deviceId));
    check(Boolean(selected), 'a specific browser fake microphone is visible after authorization');
    registry = createDeviceRegistry();
    const provider = registry.admin.registerProvider({ id: 'browser.media', name: 'Browser media', interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
    provider.registerAdapter({ id: 'media-endpoints', name: 'Media', interfaceVersion: '1.0' });
    const reconciler = createDiscoveryReconciler(provider, 'media-endpoints'), observation = mediaObservation(selected, 'unsupported');
    observation.descriptor.channels[0].capabilities[0].support = 'adapter';
    observation.descriptor.channels = Array.from({ length: channelCount }, (_, i) => ({ ...observation.descriptor.channels[0], id: `input-${i + 1}` }));
    reconciler.reconcile([observation], false);
    const device = registry.reader.list()[0], runtimeId = device.descriptor.identity.runtimeId, channelIds = device.descriptor.channels.map(channel => channel.id);
    provider.updateState(runtimeId, { ...device.state, revision: device.state.revision + 1, observedAt: device.state.observedAt + 1, connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: channelIds.map(id => ({ id, availability: 'available' })) });
    permissions = createPermissionManager(registry.reader); sessions = createSampledSignalSessions(registry.reader, permissions);
    reviews = createTrustedAcquisitionReviews({ registry: registry.reader, permissions, acquisitions: sessions });
    bindings = createTrustedMediaBindings({ registry: registry.reader, reconciler, environment });
    const owner = permissions.admin.createSession('fake capture test'), principal = permissions.admin.createPrincipal(owner, 'protected test recorder');
    const configuration = { sampleRate, channelIds, unit: 'normalized', mode: 'finite', maxFrames, encoding: 'float32' };
    const binding = await bindings.bind(runtimeId), adapter = binding.createAdapter({ channelIds });
    let update = () => {}, resolveReady; const ready = new Promise(resolve => { resolveReady = resolve; });
    const review = reviews.prepare({ principal, runtimeId, configuration, adapter, onUpdate: value => update(value) });
    check(review.description.channels.length === channelCount && calls === 1, 'specific endpoint and channels are reviewed before capture');
    const capture = review.decide('approve');
    const doc = createWavRecordingDocument({ id: 'fake-microphone', bytes: encodeWav({ sampleRate, channels: Array.from({ length: channelCount }, () => new Float32Array(0)) }), diskRevision: 'memory' });
    const controller = createRecordingController(doc, { createSession: options => { update = options.onUpdate; return capture; }, onChange: value => { if (value.state === 'review') resolveReady(); } });
    await controller.start({ sampleRate, duration: maxFrames / sampleRate, channels: channelCount, destination: 0, mode: 'append', startFrame: 0 });
    try { await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(Error(`Fake capture timed out: ${capture.state} ${capture.reason}`)), Math.max(8000, maxFrames / sampleRate * 1000 + 10000)))]); }
    catch (error) {
      const track = lastStream?.getAudioTracks()?.[0], observed = track?.getSettings?.() || {}, capabilities = track?.getCapabilities?.() || {}, constraints = track?.getConstraints?.() || {};
      throw new Error(`${error.message}; track channels=${observed.channelCount}, track rate=${observed.sampleRate}, endpoint matches=${observed.deviceId === selected.deviceId}; reported channel capability=${JSON.stringify(capabilities.channelCount)}, requested channel constraint=${JSON.stringify(constraints.channelCount)}, context rate=${adapter.status.contextSampleRate ?? 'not-created'}`);
    }
    check(calls === 2 && controller.frames === maxFrames && !doc.isDirty && lastStream.getAudioTracks()[0].getSettings().channelCount === channelCount, `${maxFrames} fake browser PCM frames use the reviewed channels and remain pending until Apply (calls=${calls}, frames=${controller.frames}, dirty=${doc.isDirty}, channels=${lastStream.getAudioTracks()[0].getSettings().channelCount}, state=${capture.state}, reason=${capture.reason})`);
    controller.apply(); check(doc.format.frames === maxFrames && doc.undo() && doc.redo(), 'fake microphone PCM uses shared WAV editing history');
    const signal = inspectSignal(doc.snapshot());
    if (maxFrames >= 4800) check(signal.every(channel => channel.peak > 0.01 && channel.peak < 0.9), `fake PCM contains bounded nonzero signal (${JSON.stringify(signal)})`);
    if (channelCount === 2 && maxFrames >= sampleRate) check(signal[0].hz440 > signal[0].hz880 * 2 && signal[1].hz880 > signal[1].hz440 * 2, `fake PCM retains channel ordering and frequency content (${JSON.stringify(signal)})`);
    check(lastStream.getTracks().every(track => track.readyState === 'ended'), 'fake browser microphone tracks stop after capture');
    controller.dispose(); doc.dispose(); review.dispose(); permissions.admin.disposeSession(owner);
    return { checks, cleanup: adapter.status.cleanup };
  } finally { reviews?.dispose(); sessions?.dispose(); bindings?.dispose(); permissions?.dispose(); registry?.admin.dispose(); application.dispose(); }
}
