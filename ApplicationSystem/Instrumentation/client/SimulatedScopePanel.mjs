// Nodevision/ApplicationSystem/Instrumentation/client/SimulatedScopePanel.mjs
// This protected panel displays reviewed simulated voltage captures through the existing device service.

import { createMockOscilloscope } from '../MockOscilloscope.mjs';
import { createFakeTekDpo2000b } from '../FakeTekDpo2000b.mjs';
import { createVirtualScopeAdapter } from '../VirtualInstrumentConnection.mjs';
import { createEngineeringWaveform } from '../EngineeringWaveform.mjs';
import { createScopeWaveformDisplay } from './ScopeWaveformDisplay.mjs';

export function createSimulatedScopePanel(service, document, generatorPanel, onCaptureInvalidated = () => {}) {
  const el = id => document.getElementById(id), admin = service.trusted.permissionAdmin;
  const display = createScopeWaveformDisplay(document);
  const owner = admin.createSession('Protected oscilloscope');
  let principal = admin.createPrincipal(owner, 'Simulated oscilloscope panel'), review, acquisition, disposed = false, generation = 0, cleanupUnconfirmed = false;
  const providerId = 'instrument.mock-scope', adapterId = 'simulated-voltage';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated oscilloscope', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated voltage input', interfaceVersion: '1.0' });
  provider.registerAdapter({ id: 'tek-fake-voltage', name: 'Tek DPO2004B fake transport', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'protected-scope' }, ids = ['ch1', 'ch2'];
  const channels = ids.map(id => ({ id, direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }));
  const descriptor = { schemaVersion: '1.0', identity, name: 'Simulated oscilloscope', origin: 'simulated', classifications: ['device.measurement.oscilloscope'], capabilities: [], channels };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: ids.map(id => ({ id, availability: 'available' })) };
  const registered = provider.registerDevice(adapterId, descriptor, state);
  generatorPanel.setDestination({ runtimeId: registered.runtimeId, channels: registered.channels });
  const fakeIdentity = { providerId, runtimeId: 'fake-tek-dpo2004b' };
  const fakeRegistered = provider.registerDevice('tek-fake-voltage', { ...descriptor, identity: fakeIdentity, name: 'Tek DPO2004B fake-transport test device' }, { ...state, ...fakeIdentity });
  let fakeScope, virtualScope, reviewedChannel, reviewedKind, reviewedCalibrations, lastCapture;
  const status = value => { if (!disposed) el('scope-status').textContent = value; };
  const run = fn => async event => { try { await fn(event); } catch (error) { status(error.message || 'Scope operation failed.'); } };
  function plot(result) {
    let low = Infinity, high = -Infinity;
    for (const samples of result.channels) for (const value of samples) { low = Math.min(low, value); high = Math.max(high, value); }
    const captured = fakeScope?.capture?.waveform;
    const waves = result.channels.map((values, index) => createEngineeringWaveform({ samples: values, interval: captured?.calibration.xIncrement ?? result.timing?.interval ?? 1 / result.sampleRate, origin: captured?.calibration.xZero ?? virtualScope?.capture?.origin ?? result.timing?.origin ?? 0, channel: captured?.channel ?? (reviewedChannel === 'both' ? `CH${index + 1}` : reviewedChannel.toUpperCase()), metadata: captured ? { calibration: 'fake Tek preamble' } : { calibration: 'synthetic', ...(reviewedCalibrations?.[index] || {}) } }));
    lastCapture = { id: crypto.randomUUID(), observedAt: new Date().toISOString(), waves, synchronization: waves.length > 1 && reviewedChannel === 'both' && !fakeScope && !virtualScope ? 'shared-acquisition' : undefined, source: reviewedKind === 'tek-fake' ? 'Tek DPO2004B fake transport' : reviewedKind === 'virtual' ? 'Virtual generator' : 'Simulated oscilloscope', calibration: captured?.calibration ? { ...captured.calibration } : null, identity: fakeScope?.capture?.identity || null, raw: captured?.raw?.slice() || null };
    display.showMany(waves);
    el('scope-calibration').textContent = captured ? 'Calibration: fake Tek waveform preamble.' : `Calibration: ${waves.map(wave => `${wave.channel} gain ${wave.metadata.gain ?? 1} V, offset ${wave.metadata.offsetVolts ?? 0} V`).join(' · ')} (synthetic).`;
    el('scope-info').textContent = `${result.frames} samples · ${(result.frames / result.sampleRate * 1000).toFixed(2)} ms · ${low.toFixed(3)} to ${high.toFixed(3)} V · ${reviewedKind === 'tek-fake' ? 'fake Tek preamble calibration' : 'synthetic calibration'}${waves.length > 1 ? (lastCapture.synchronization ? ' · simultaneous shared clock · CH2 source phase +90° before gain' : ' · channel synchronization unknown') : ''}`;
  }
  el('scope-start').addEventListener('click', run(() => {
    if (cleanupUnconfirmed) throw Error('Scope cleanup is unconfirmed; close this instrumentation session before trying again.');
    if (review || acquisition) throw Error('Finish or revoke the current scope acquisition first.');
    lastCapture = null; onCaptureInvalidated(); el('scope-info').textContent = 'Previous plot is historical and cannot be transferred; complete a new acquisition.';
    const id = el('scope-channel').value, sampleRate = Number(el('scope-rate').value), maxFrames = Number(el('scope-length').value);
    if (![...ids, 'both'].includes(id) || !Number.isSafeInteger(sampleRate) || sampleRate < 1000 || sampleRate > 768000 || !Number.isSafeInteger(maxFrames) || maxFrames < 16 || maxFrames > 8192) throw Error('Choose a sample rate from 1,000 to 768,000 Hz and 16 to 8,192 samples.');
    const selected = el('scope-instrument').value, fake = selected === 'tek-fake', virtual = selected === 'virtual', device = fake ? fakeRegistered : registered;
    if (id === 'both' && (fake || virtual)) throw Error('Synchronized two-channel acquisition is available only for the simulated oscilloscope.');
    reviewedChannel = id; reviewedKind = selected;
    const osWorker = document.querySelector('meta[name="nodevision-fake-usbtmc-os-worker"]')?.content === 'enabled';
    fakeScope = fake ? createFakeTekDpo2000b({ channel: id.toUpperCase(), channelId: device.channels[id], sampleRate, frames: maxFrames, osWorker }) : null;
    const triggerMode = el('scope-trigger').value;
    if (fake && triggerMode !== 'immediate') throw Error('The fake Tek capture supports immediate triggering only.');
    const trigger = { mode: triggerMode, thresholdVolts: Number(el('scope-threshold').value), pretriggerFrames: Math.floor(maxFrames * Number(el('scope-pretrigger').value) / 100), timeoutFrames: sampleRate };
    virtualScope = virtual ? createVirtualScopeAdapter({ connection: generatorPanel.getConnection(id), providerId, adapterId, channelId: device.channels[id], sampleRate, frames: maxFrames, trigger }) : null;
    const scope = fake || virtual ? { adapter: fake ? fakeScope.adapter : virtualScope, configuration: { acquisition: { sampleRate, maxFrames, channelIds: [device.channels[id]], unit: 'V', mode: 'finite', encoding: fake ? 'float64' : 'float32', ...(fake ? { timing: { interval: 1 / sampleRate, origin: -maxFrames / sampleRate / 4 } } : {}) } } } : createMockOscilloscope({ sampleRate, maxFrames, trigger: triggerMode === 'immediate' ? { mode: 'immediate' } : trigger, channels: (id === 'both' ? ids : [id]).map(channel => ({ id: device.channels[channel], amplitudeVolts: Number(el(`scope-${channel}-gain`).value), offsetVolts: Number(el(`scope-${channel}-offset`).value), frequencyHz: id === 'both' ? 100 : channel === 'ch1' ? 100 : 250, phaseDegrees: id === 'both' && channel === 'ch2' ? 90 : 0 })) });
    reviewedCalibrations = scope.configuration.calibrations;
    review = service.trusted.prepareAcquisitionReview({ principal, runtimeId: device.runtimeId, configuration: scope.configuration.acquisition, adapter: scope.adapter });
    const calibrationDetails = reviewedCalibrations?.map((value, index) => `${id === 'both' ? `CH${index + 1}` : id.toUpperCase()} gain ${value.gain} V, offset ${value.offsetVolts} V`).join('; ');
    const triggerDetails = triggerMode === 'immediate' ? '' : ` (threshold ${trigger.thresholdVolts} V, ${trigger.pretriggerFrames} pre-trigger frames)`;
    el('scope-review-details').textContent = `${fake ? `Tek DPO2004B fake-transport test device (query only${osWorker ? ', simulated OS worker' : ''})` : virtual ? 'Virtual generator connection' : 'Simulated oscilloscope'} · ${id === 'both' ? 'CH1 + CH2 (shared clock)' : id.toUpperCase()} · ${sampleRate} Hz · ${maxFrames} samples · volts · ${fake ? 'fake stopped waveform and preamble' : `simulated ${triggerMode} trigger${id === 'both' && triggerMode !== 'immediate' ? ' on CH1' : ''}${triggerDetails} · synthetic calibration${calibrationDetails ? `: ${calibrationDetails}` : ''}`} · one use.`;
    el('scope-review').showModal(); status('Awaiting one-use simulated acquisition approval.');
  }));
  el('scope-approve').addEventListener('click', run(async event => {
    if (!event.isTrusted || !review || review.state !== 'pending') throw Error('Approval requires a direct user action and a pending review.');
    const activeReview = review, current = ++generation;
    try {
      const local = acquisition = activeReview.decide('approve'); el('scope-review').close(); status('Acquiring simulated voltage.');
      await local.start(); await local.closed;
      if (disposed || current !== generation) return;
      if (local.cleanupStatus !== 'adapter-stop-completed') { cleanupUnconfirmed = true; throw Error('Scope cleanup is unconfirmed; close this instrumentation session before trying again.'); }
      if (local.state !== 'completed') throw Error(`Acquisition ${local.state}: ${local.reason}`);
      const result = local.takeResult(); plot(result); status(`Acquisition ${local.state}: ${local.reason}. Cleanup ${local.cleanupStatus}.`);
    } finally {
      if (!disposed && current === generation) { acquisition = null; activeReview.dispose(); review = null; }
    }
  }));
  el('scope-deny').addEventListener('click', run(event => {
    if (!event.isTrusted || !review || review.state !== 'pending') throw Error('Denial requires a direct user action and a pending review.');
    review.decide('deny'); review = null; admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Simulated oscilloscope panel');
    el('scope-review').close(); status('Simulated acquisition denied.');
  }));
  el('scope-review').addEventListener('close', () => { if (review?.state === 'pending') { review.cancel(); review = null; status('Simulated acquisition review cancelled.'); } });
  el('scope-stop').addEventListener('click', run(async () => { if (acquisition) { status('Stopping simulated acquisition.'); await acquisition.stop(); } }));
  el('scope-export-record').addEventListener('click', run(event => {
    if (!event.isTrusted || !lastCapture || review || acquisition) throw Error('Finish acquiring a waveform before export.');
    if (!window.confirm('Export the simulated acquisition record? A file saved to a shared location can be read by other applications.')) return;
    const capture = lastCapture, record = { version: 1, kind: 'nodevision.simulated-scope-acquisition', id: capture.id, observedAt: capture.observedAt, source: capture.source, synchronization: capture.synchronization || (capture.waves.length === 1 ? 'single-channel' : 'unknown'), instrument: capture.identity, calibration: capture.calibration, rawCodes: capture.raw ? Array.from(capture.raw) : null,
      channels: capture.waves.map(wave => ({ channel: wave.channel, unit: wave.unit, interval: wave.interval, origin: wave.origin, metadata: wave.metadata, samples: Array.from(wave.samples) })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(record) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nodevision-scope-acquisition.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); status('Simulated acquisition record exported.');
  }));
  el('scope-revoke').addEventListener('click', run(async event => {
    if (!event.isTrusted || !review) throw Error('Revocation requires a direct user action and an acquisition.');
    generation++; const active = acquisition; review.revoke(); await active?.closed; review = null; acquisition = null;
    if (active && active.cleanupStatus !== 'adapter-stop-completed') cleanupUnconfirmed = true;
    if (!disposed) { admin.disposePrincipal(principal); principal = admin.createPrincipal(owner, 'Simulated oscilloscope panel'); }
    if (el('scope-review').open) el('scope-review').close(); status(cleanupUnconfirmed ? 'Scope cleanup is unconfirmed; close this instrumentation session before trying again.' : `Simulated acquisition revoked. Cleanup ${active?.cleanupStatus || 'not-started'}.`);
  }));
  return Object.freeze({ getCapture() { if (disposed || !lastCapture || review || acquisition) throw Error('Finish scope acquisition and acquire a waveform first.'); return lastCapture; }, dispose() { if (disposed) return; disposed = true; lastCapture = null; generation++; review?.dispose(); acquisition?.dispose(); admin.disposePrincipal(principal); admin.disposeSession(owner); provider.deregister(); } });
}
