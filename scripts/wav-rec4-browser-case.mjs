(async () => {
  const { createDeviceRegistry } = await import('/DeviceManagement/DeviceRegistry.mjs');
  const { createPermissionManager } = await import('/DeviceManagement/PermissionManager.mjs');
  const { createSampledSignalSessions } = await import('/DeviceManagement/SampledSignalSessions.mjs');
  const { fixtureProvider, fixtureRecord } = await import('/DeviceManagement/RegistryFixtures.mjs');
  const { createMicrophonePcmAdapter } = await import('/DeviceManagement/MicrophonePcmAdapter.mjs');
  const { createRecordingController } = await import('/PanelInstances/Common/Waveform/Wav/RecordingController.mjs');
  const { createWavRecordingDocument } = await import('/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs');
  const { encodeWav } = await import('/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs');
  const checks = [], check = (ok, label) => { if (!ok) throw Error(label); checks.push(label); };
  const generator = new AudioContext({ sampleRate: 48000 }), oscillator = generator.createOscillator(), destination = generator.createMediaStreamDestination();
  oscillator.frequency.value = 440; oscillator.connect(destination); oscillator.start(); await generator.resume();
  const stream = destination.stream, track = stream.getAudioTracks()[0];
  // A MediaStream graph may initially deliver silence while crossing audio contexts.
  // Verify the generated source itself is live before starting the finite capture;
  // this does not discard or alter any acquired PCM samples.
  const monitor = new AudioContext({ sampleRate: 48000 });
  const sourceMonitor = monitor.createMediaStreamSource(stream), analyser = monitor.createAnalyser(), muted = monitor.createGain();
  muted.gain.value = 0; sourceMonitor.connect(analyser); analyser.connect(muted); muted.connect(monitor.destination);
  await monitor.resume();
  const sourceSamples = new Float32Array(analyser.fftSize);
  let sourcePeak = 0;
  for (let i = 0; i < 200 && sourcePeak < 0.01; i++) {
    await new Promise(resolve => setTimeout(resolve, 10)); analyser.getFloatTimeDomainData(sourceSamples);
    sourcePeak = Math.max(...sourceSamples.map(Math.abs));
  }
  check(sourcePeak >= 0.01, 'generated MediaStream is nonzero before acquisition');
  const settings = track.getSettings.bind(track);
  track.getSettings = () => ({ ...settings(), deviceId: 'generated-stream', channelCount: 2 });
  let requests = 0;
  const environment = { isSecureContext: true, AudioContext, AudioWorkletNode, navigator: { mediaDevices: { async getUserMedia() { requests++; return stream; } } } };
  const registry = createDeviceRegistry(), provider = fixtureProvider(registry).handle, fixture = fixtureRecord(0);
  fixture.descriptor.channels = Array.from({ length: 2 }, (_, i) => ({ ...fixture.descriptor.channels[0], id: `ch-${i}`, unit: 'normalized' }));
  fixture.state.connection = 'connected'; fixture.state.operation = 'ready'; fixture.state.capabilities = [{ id: 'acquisition.sampled-signal', status: 'available' }];
  fixture.state.channels = fixture.descriptor.channels.map(channel => ({ id: channel.id, availability: 'available' }));
  const runtimeId = provider.registerDevice('fixture-adapter', fixture.descriptor, fixture.state).runtimeId;
  const permissions = createPermissionManager(registry.reader), sessions = createSampledSignalSessions(registry.reader, permissions);
  const owner = permissions.admin.createSession('browser test'), principal = permissions.admin.createPrincipal(owner, 'fake microphone');
  // The new acquisition context can initially receive silence even when a separate
  // monitor is already live. Capture enough real frames to include its startup.
  const captureFrames = 16384;
  const configuration = { sampleRate: 48000, channelIds: ['ch-0', 'ch-1'], unit: 'normalized', mode: 'finite', maxFrames: captureFrames, encoding: 'float32' };
  const adapter = createMicrophonePcmAdapter({ providerId: 'fixture.provider', adapterId: 'fixture-adapter', runtimeId, deviceId: 'generated-stream', channelIds: configuration.channelIds, environment });
  const open = extra => sessions.open({ principal, runtimeId, configuration, adapter, ...extra });
  try {
    try { open(); throw Error('Unexpected authorization'); } catch (error) { if (!String(error).includes('authorization denied')) throw error; }
    check(requests === 0, 'trusted session denial prevents fake media request');
    const rules = [];
    for (const channelId of configuration.channelIds) {
      const operation = { target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
      rules.push(permissions.admin.decide(permissions.consumer.request(principal, operation), 'granted').ruleId);
    }
    const doc = createWavRecordingDocument({ id: 'fake-mic.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(16), new Float32Array(16)] }), diskRevision: 'test' });
    let review; const ready = new Promise(resolve => { review = resolve; });
    const controller = createRecordingController(doc, { createSession: ({ onUpdate }) => open({ onUpdate }), onChange: update => { if (update.state === 'review') review(); } });
    await controller.start({ sampleRate: 48000, duration: captureFrames / 48000, channels: 2, destination: 0, mode: 'append', startFrame: 0 });
    await Promise.race([ready, new Promise((_, reject) => setTimeout(() => reject(Error('Fake microphone capture timed out')), 4000))]);
    check(requests === 1 && controller.frames === captureFrames, 'actual AudioWorklet delivered bounded generated stereo PCM');
    check(doc.format.frames === 16 && !doc.isDirty, 'fake microphone samples remain temporary until Apply');
    controller.apply(); check(doc.format.frames === 16 + captureFrames, 'fake microphone PCM applied through shared recording transaction');
    const pcm = new DataView(doc.snapshot()); let nonzero = false;
    for (let frame = 16; frame < 16 + captureFrames; frame++) if (pcm.getInt16(44 + frame * 4, true) !== 0) { nonzero = true; break; }
    check(nonzero, 'generated signal contains nonzero PCM samples');
    check(doc.undo() && doc.format.frames === 16 && doc.redo() && doc.format.frames === 16 + captureFrames, 'fake microphone transaction undo and redo');
    check(track.readyState === 'ended', 'generated MediaStream track stopped at capacity');
    controller.dispose(); doc.dispose();
    const secondDestination = generator.createMediaStreamDestination(); oscillator.connect(secondDestination);
    const secondStream = secondDestination.stream, secondTrack = secondStream.getAudioTracks()[0], secondSettings = secondTrack.getSettings.bind(secondTrack);
    secondTrack.getSettings = () => ({ ...secondSettings(), deviceId: 'generated-stream', channelCount: 2 });
    const secondEnvironment = { ...environment, navigator: { mediaDevices: { async getUserMedia() { return secondStream; } } } };
    const secondAdapter = createMicrophonePcmAdapter({ providerId: 'fixture.provider', adapterId: 'fixture-adapter', runtimeId, deviceId: 'generated-stream', channelIds: configuration.channelIds, environment: secondEnvironment });
    let delivered = 0;
    const revoked = sessions.open({ principal, runtimeId, configuration, adapter: secondAdapter, onSamples() { delivered++; permissions.admin.revoke(rules[0]); } });
    await revoked.start(); await Promise.race([revoked.closed, new Promise((_, reject) => setTimeout(() => reject(Error('Revocation timed out')), 4000))]);
    check(delivered === 1 && revoked.state === 'faulted' && secondTrack.readyState === 'ended', 'real worklet session revocation stops generated stream after authorized delivery');
    let resultRejected = false; try { revoked.takeResult(); } catch { resultRejected = true; }
    check(resultRejected, 'revoked worklet samples are unavailable');
  } finally { sessions.dispose(); permissions.dispose(); registry.admin.dispose(); oscillator.stop(); await monitor.close(); await generator.close(); }
  return { checks, media: 'generated MediaStream; no physical microphone', audibleOutput: 'not tested' };
})()
