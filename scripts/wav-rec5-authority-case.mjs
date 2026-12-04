// Nodevision/scripts/wav-rec5-authority-case.mjs
// This browser expression tests trusted review and device binding with generated media, not production authority or physical capture.
(async () => {
  const { createDeviceRegistry } = await import('/DeviceManagement/DeviceRegistry.mjs');
  const { createDiscoveryReconciler } = await import('/DeviceManagement/DiscoveryReconcile.mjs');
  const { createTrustedMediaBindings } = await import('/DeviceManagement/TrustedMediaBindings.mjs');
  const { createTrustedAcquisitionReviews } = await import('/DeviceManagement/TrustedAcquisitionReview.mjs');
  const { createPermissionManager } = await import('/DeviceManagement/PermissionManager.mjs');
  const { createSampledSignalSessions } = await import('/DeviceManagement/SampledSignalSessions.mjs');
  const { mediaObservation } = await import('/DeviceManagement/MediaObservations.mjs');
  const { createWavRecordingDocument } = await import('/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs');
  const { encodeWav } = await import('/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs');
  const { createRecordingController } = await import('/PanelInstances/Common/Waveform/Wav/RecordingController.mjs');
  const checks = [], check = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
  const generator = new AudioContext({ sampleRate: 48000 }), oscillator = generator.createOscillator(); oscillator.frequency.value = 440; oscillator.start(); await generator.resume();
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
  const original = registry.reader.list()[0], runtimeId = original.descriptor.identity.runtimeId, channelId = original.descriptor.channels[0].id;
  provider.updateState(runtimeId, { ...original.state, revision: original.state.revision + 1, observedAt: original.state.observedAt + 1, connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: [{ id: channelId, availability: 'available' }] });
  const permissions = createPermissionManager(registry.reader), sessions = createSampledSignalSessions(registry.reader, permissions);
  const reviews = createTrustedAcquisitionReviews({ registry: registry.reader, permissions, acquisitions: sessions }), bindings = createTrustedMediaBindings({ registry: registry.reader, reconciler, environment });
  const owner = permissions.admin.createSession('trusted test fixture'), principal = permissions.admin.createPrincipal(owner, 'trusted test editor');
  const configuration = { sampleRate: 48000, channelIds: [channelId], unit: 'normalized', mode: 'finite', maxFrames: 2048, encoding: 'float32' };
  try {
    const binding = await bindings.bind(runtimeId), adapter = binding.createAdapter({ channelIds: [channelId] });
    let impersonation = false;
    try { reviews.prepare({ principal: {}, runtimeId, configuration, adapter }); } catch { impersonation = true; }
    check(impersonation && calls === 0, 'unissued principal cannot prepare review or request generated media');
    const deniedPrincipal = permissions.admin.createPrincipal(owner, 'denied trusted fixture');
    const deniedReview = reviews.prepare({ principal: deniedPrincipal, runtimeId, configuration, adapter }); deniedReview.decide('deny');
    let deniedReplay = false; try { deniedReview.decide('approve'); } catch { deniedReplay = true; }
    check(deniedReplay && calls === 0, 'explicit denial cannot be replayed into browser acquisition');
    const doc = createWavRecordingDocument({ id: 'trusted-fixture.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(16)] }), diskRevision: 'test' });
    let reviewReady; const ready = new Promise(resolve => { reviewReady = resolve; });
    let onUpdate = () => {};
    const review = reviews.prepare({ principal, runtimeId, configuration, adapter, onUpdate: update => onUpdate(update) });
    check(review.description.consumer === 'trusted test editor' && review.description.channels[0] === channelId && review.description.processing.echoCancellation === false && calls === 0, 'scope and processing review precedes media acquisition');
    const session = review.decide('approve'); let replay = false; try { review.decide('approve'); } catch { replay = true; }
    check(replay, 'approval cannot be replayed');
    const controller = createRecordingController(doc, { createSession: options => { onUpdate = options.onUpdate; return session; }, onChange: update => { if (update.state === 'review') reviewReady(); } });
    await controller.start({ sampleRate: 48000, duration: 2048 / 48000, channels: 1, destination: 0, mode: 'append', startFrame: 0 });
    await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(Error('Trusted fixture capture timed out')), 4000))]);
    check(calls === 1 && controller.frames === 2048 && !doc.isDirty, 'approved generated PCM stays temporary until Apply');
    controller.apply(); check(doc.format.frames === 2064 && doc.undo() && doc.redo(), 'approved PCM uses shared recording transaction and history');
    controller.dispose(); doc.dispose(); review.dispose();
    newStream(); const principal2 = permissions.admin.createPrincipal(owner, 'second trusted fixture');
    const secondAdapter = binding.createAdapter({ channelIds: [channelId] }); let delivered = 0, secondReview;
    secondReview = reviews.prepare({ principal: principal2, runtimeId, configuration, adapter: secondAdapter, onSamples() { delivered++; secondReview.revoke(); } });
    const secondSession = secondReview.decide('approve'); await secondSession.start();
    await Promise.race([secondSession.closed, new Promise((_, reject) => setTimeout(() => reject(Error('Trusted fixture revocation timed out')), 4000))]);
    check(delivered === 1 && secondSession.state !== 'active' && track.readyState === 'ended', 'revocation stops generated input and subsequent protected delivery');
  } finally { reviews.dispose(); sessions.dispose(); bindings.dispose(); permissions.dispose(); registry.admin.dispose(); oscillator.stop(); await generator.close(); }
  return { checks, boundary: 'trusted in-process harness only; not a production principal or UI', media: 'generated MediaStream; no physical microphone' };
})()
